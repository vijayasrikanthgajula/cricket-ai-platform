# backend/app/services/player_tracker.py
"""YOLO11 + ByteTrack person tracking. All distances are image pixels, not metres."""
import math
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np

from app.services.computation_engine import compute_kinematics

TRACKER_YAML = Path(__file__).with_name("bytetrack_cricket.yaml")
# track_buffer: frames a lost track is kept. match_thresh: higher accepts looser overlap.
TRACKER_CONFIG = """tracker_type: bytetrack
track_high_thresh: 0.35
track_low_thresh: 0.10
new_track_thresh: 0.55
track_buffer: 75
match_thresh: 0.85
fuse_score: True
"""


class TrackingError(ValueError):
    pass


@lru_cache(maxsize=1)
def _tracker_yaml():
    if not TRACKER_YAML.exists():  # keeps your manual tuning
        TRACKER_YAML.write_text(TRACKER_CONFIG)
    return str(TRACKER_YAML)


def _kinematics(points):
    """ADAPTER: edit here if your compute_kinematics signature or keys differ.
    Assumed: input [{"x","y","t"}], output dict with the three keys below."""
    result = compute_kinematics(points)
    keys = ("avg_speed", "peak_speed", "peak_acceleration")
    if not isinstance(result, dict) or any(k not in result for k in keys):
        raise RuntimeError(f"compute_kinematics output does not match the adapter; expected keys {keys}")
    return {k: round(float(result[k]), 2) for k in keys}


def _iou(a, b):
    w = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    h = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = w * h
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / union if union > 0 else 0.0


def _foot(box):
    return (box[0] + box[2]) / 2, box[3]


def drop_duplicates(tracks, iou_thresh=0.8):
    """Remove a shorter track that sits on top of a longer one for most of its life."""
    kept = []
    for tr in sorted(tracks, key=lambda t: len(t["obs"]), reverse=True):
        duplicate = any(
            tr["shot"] == k["shot"]
            and sum(_iou(box, k["obs"][f][1]) >= iou_thresh
                    for f, (_, box) in tr["obs"].items() if f in k["obs"]) > 0.7 * len(tr["obs"])
            for k in kept)
        if not duplicate:
            kept.append(tr)
    return kept


def merge_fragments(tracks, max_gap_sec=1.5, max_dist_heights=1.0, short_sec=1.0):
    """Join a track to an earlier one that ended nearby, when either piece is short."""
    merged = []
    for tr in sorted(tracks, key=lambda t: min(t["obs"])):
        first_t, first_box = tr["obs"][min(tr["obs"])]
        best, best_cost = None, 1.0
        for old in merged:
            if old["shot"] != tr["shot"] or max(old["obs"]) >= min(tr["obs"]):
                continue
            last_t, last_box = old["obs"][max(old["obs"])]
            gap = first_t - last_t
            h1, h2 = last_box[3] - last_box[1], first_box[3] - first_box[1]
            if gap > max_gap_sec or min(h1, h2) <= 0 or min(h1, h2) / max(h1, h2) < 0.6:
                continue
            spans = [s["obs"][max(s["obs"])][0] - s["obs"][min(s["obs"])][0] for s in (old, tr)]
            if min(spans) > short_sec:
                continue
            cost = math.dist(_foot(last_box), _foot(first_box)) / (max_dist_heights * max(h1, h2))
            if cost < best_cost:
                best, best_cost = old, cost
        if best:
            best["obs"].update(tr["obs"])
        else:
            merged.append({"shot": tr["shot"], "obs": dict(tr["obs"])})
    return merged


def _trajectory(obs, window=5):
    """Foot positions, median-smoothed to limit box jitter in acceleration."""
    frames = sorted(obs)
    xy = np.array([_foot(obs[f][1]) for f in frames])
    half = window // 2
    return [{"x": round(float(x), 1), "y": round(float(y), 1), "t": round(obs[f][0], 3)}
            for i, f in enumerate(frames)
            for x, y in [np.median(xy[max(0, i - half): i + half + 1], axis=0)]]


def track_players(video_path, start_sec=0.0, end_sec=None, model_path="yolo11n.pt",
                  min_frames=8, cut_threshold=0.18, max_window_sec=60.0):
    from ultralytics import YOLO  # lazy: slow import

    if start_sec < 0 or (end_sec is not None and end_sec <= start_sec):
        raise TrackingError("Need 0 <= start_sec < end_sec.")
    end_sec = start_sec + max_window_sec if end_sec is None else end_sec
    if end_sec - start_sec > max_window_sec:
        raise TrackingError(f"Window is limited to {max_window_sec} seconds.")

    cap = cv2.VideoCapture(str(video_path))
    try:
        if not cap.isOpened():
            raise TrackingError("Cannot open video (corrupt file or unsupported codec).")
        fps = cap.get(cv2.CAP_PROP_FPS)
        if not math.isfinite(fps) or not 0 < fps <= 1000:
            fps = 25.0
        # A new model per call, so tracker state never leaks between requests.
        model = YOLO(model_path)
        raw, prev, shot, frame_no, processed = {}, None, 0, 0, 0
        while frame_no / fps < end_sec and cap.grab():
            t = frame_no / fps
            frame_no += 1
            if t < start_sec:
                continue
            ok, frame = cap.retrieve()
            if not ok:
                continue
            gray = cv2.cvtColor(cv2.resize(frame, (160, 90)), cv2.COLOR_BGR2GRAY)
            if prev is not None and np.mean(cv2.absdiff(gray, prev)) / 255 >= cut_threshold:
                shot += 1  # camera cut: identities cannot be carried across by position
                for tracker in model.predictor.trackers:
                    tracker.reset()
            prev = gray
            processed += 1
            boxes = model.track(frame, tracker=_tracker_yaml(), persist=True, classes=[0],
                                conf=0.1, iou=0.6, verbose=False)[0].boxes
            if boxes.id is None:
                continue
            for tid, box in zip(boxes.id.int().tolist(), boxes.xyxy.tolist()):
                track = raw.setdefault((shot, tid), {"shot": shot, "obs": {}})
                track["obs"][frame_no - 1] = (t, box)
    finally:
        cap.release()

    if not processed:
        raise TrackingError("No frames found in the requested window.")

    tracks = merge_fragments(drop_duplicates(list(raw.values())))
    players = []
    for tr in tracks:
        if len(tr["obs"]) < min_frames:
            continue
        path = _trajectory(tr["obs"])
        step = max(1, math.ceil(len(path) / 20))
        players.append({"track_id": len(players) + 1, "shot": tr["shot"], "frames_seen": len(path),
                        **_kinematics(path), "trajectory_sample": path[::step]})

    return {"fps": round(fps, 2), "start_sec": start_sec, "end_sec": round(frame_no / fps, 2),
            "frames_processed": processed, "shots": shot + 1,
            "units": {"position": "px", "speed": "px/s", "acceleration": "px/s^2"},
            "camera_motion_compensated": False, "players": players}
