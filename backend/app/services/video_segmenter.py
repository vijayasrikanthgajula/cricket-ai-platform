# backend/app/services/video_segmenter.py
"""Heuristic segmentation from motion and grass colour. It does NOT recognise deliveries."""
import math

import cv2
import numpy as np

ACTION = "Active Delivery / Action Replay"
BREAK = "Dead Ball / Ad / Static Break"


class VideoError(ValueError):
    pass


def segment_video(path, sample_fps=5.0, motion_threshold=0.02, cut_threshold=0.18,
                  min_green=0.12, min_segment_sec=1.5):
    cap = cv2.VideoCapture(str(path))
    try:
        if not cap.isOpened():
            raise VideoError("Cannot open video. The file may be corrupt or its codec unsupported.")
        fps = cap.get(cv2.CAP_PROP_FPS)
        if not math.isfinite(fps) or not 0 < fps <= 1000:
            fps = 25.0
        step = max(1, round(fps / sample_fps))
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

        samples, prev, total = [], None, 0
        while cap.grab():
            if total % step == 0:
                ok, frame = cap.retrieve()
                if ok:
                    small = cv2.resize(frame, (160, 90))
                    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
                    hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
                    green = float(np.mean(cv2.inRange(hsv, (35, 40, 40), (85, 255, 255)) > 0))
                    diff = 0.0 if prev is None else float(np.mean(cv2.absdiff(gray, prev))) / 255
                    samples.append((total / fps, diff, green))
                    prev = gray
            total += 1
    finally:
        cap.release()

    if not samples:
        raise VideoError("No readable frames in video.")
    duration = total / fps

    # Split at camera cuts and where smoothed activity changes state.
    diffs = [0.0 if d >= cut_threshold else d for _, d, _ in samples]
    bounds, state = [0], None
    for i in range(len(samples)):
        active = np.mean(diffs[max(0, i - 2): i + 3]) >= motion_threshold
        cut = samples[i][1] >= cut_threshold
        long_enough = samples[i][0] - samples[bounds[-1]][0] >= min_segment_sec
        if state is None:
            state = active
        elif (cut or active != state) and long_enough:
            bounds.append(i)
            state = active

    # Fold a very short tail into the previous segment.
    if len(bounds) > 1 and duration - samples[bounds[-1]][0] < min_segment_sec:
        bounds.pop()

    segments = []
    for n, start in enumerate(bounds):
        end = bounds[n + 1] if n + 1 < len(bounds) else len(samples)
        motion = float(np.mean(diffs[start:end]))
        green = float(np.mean([s[2] for s in samples[start:end]]))
        segments.append({
            "start_sec": round(samples[start][0], 2),
            "end_sec": round(samples[end][0] if end < len(samples) else duration, 2),
            "label": ACTION if motion >= motion_threshold and green >= min_green else BREAK,
            "motion_score": round(motion, 4),
        })

    return {
        "duration_sec": round(duration, 2), "fps": round(fps, 2), "width": width,
        "height": height, "total_frames": total, "segments": segments,
        "method": "motion_heuristic",
        "warnings": ["Video is very short; segmentation is unreliable."] if duration < 2 * min_segment_sec else [],
    }
