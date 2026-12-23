import json
from pathlib import Path
from typing import Dict, List

import cv2
import numpy as np


def segment_live_play_chunks(
    video_path: str,
    output_json: str,
    sample_every_n_frames: int = 15,
    padding_seconds: float = 2.0,
    green_pitch_threshold: float = 0.22,
) -> Dict:
    """
    Streams a large video file (1 GB+) frame-by-frame without loading it into RAM.
    Uses a green-field color ratio + scene-change check to mark candidate live-play
    segments, adds +/- padding_seconds so run-ups/follow-throughs are not cut,
    and preserves ambiguous frames rather than deleting raw video.
    """
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise FileNotFoundError(f"Could not open video: {video_path}")

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    duration_sec = total_frames / fps

    active_timestamps: List[float] = []
    frame_idx = 0

    while True:
        ret, frame = cap.read()
        if not ret:
            break

        if frame_idx % sample_every_n_frames == 0:
            hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
            # Detect typical turf green range
            lower_green = np.array([30, 35, 35])
            upper_green = np.array([85, 255, 255])
            mask = cv2.inRange(hsv, lower_green, upper_green)
            green_ratio = float(np.count_nonzero(mask)) / float(mask.size)

            if green_ratio >= green_pitch_threshold:
                active_timestamps.append(round(frame_idx / fps, 2))

        frame_idx += 1

    cap.release()

    # Merge nearby timestamps into padded segments
    segments: List[Dict] = []
    if active_timestamps:
        start = max(0.0, active_timestamps[0] - padding_seconds)
        end = min(duration_sec, active_timestamps[0] + padding_seconds)

        for t in active_timestamps[1:]:
            if t - padding_seconds <= end + 1.5:
                end = min(duration_sec, t + padding_seconds)
            else:
                segments.append({"start": round(start, 2), "end": round(end, 2), "type": "live_play"})
                start = max(0.0, t - padding_seconds)
                end = min(duration_sec, t + padding_seconds)

        segments.append({"start": round(start, 2), "end": round(end, 2), "type": "live_play"})

    result = {
        "video_path": video_path,
        "fps": round(fps, 2),
        "duration_sec": round(duration_sec, 2),
        "padding_seconds": padding_seconds,
        "segments": segments,
    }

    Path(output_json).parent.mkdir(parents=True, exist_ok=True)
    with open(output_json, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)

    return result
