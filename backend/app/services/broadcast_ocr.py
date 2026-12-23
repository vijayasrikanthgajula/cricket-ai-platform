# backend/app/services/broadcast_ocr.py
"""Read the broadcast scoreboard into a timeline. Unreadable or ambiguous values stay None."""
import math
import re
from difflib import SequenceMatcher
from functools import lru_cache

import cv2

from app.core.database import get_connection

NAME = r"[A-Za-z][A-Za-z.'\- ]{1,30}?"
MARK = r"[*▶►>]"
BATTER = re.compile(rf"(?P<pre>{MARK})?\s*(?P<name>{NAME})\s*(?P<post>{MARK})?\s*"
                    r"(?<![\d./-])\d{1,3}(?:\s*\(\s*|\s+)\d{1,3}(?![\d./-])\s*\)?")
BOWLER = re.compile(rf"(?P<name>{NAME})\s*(?<![\d./])(?P<w>10|\d)\s*[-/]\s*\d{{1,3}}(?!\d)")
SCORE = re.compile(r"(?<![\d./-])(\d{1,3})\s*([/-])\s*(10|\d)(?![\d./-])")
OVERS = [re.compile(p, re.I) for p in (
    r"(?<![\d.])(\d{1,2}\.[0-6])\s*(?:ov|overs)\b",
    r"\b(?:ov|overs)\.?\s*:?\s*(\d{1,2}\.[0-6])(?!\d)",
    r"\(\s*(\d{1,2}\.[0-6])\s*\)")]


class OCRError(ValueError):
    pass


def _norm(text):
    return re.sub(r"[^a-z ]", " ", text.lower()).split()


def _fix_ocr(line):
    """Repair zero-for-letter-O slips, as in K0HLI or 0V."""
    line = re.sub(r"(?<=[A-Za-z])0(?=[A-Za-z])", "O", line)
    return re.sub(r"(?<![\d.])0(?=[Vv])", "O", line)


def load_names():
    conn = get_connection()
    try:
        squad = [r["name"] for r in conn.execute("SELECT name FROM players")]
        career = [r["player_name"] for r in conn.execute("SELECT player_name FROM cricsheet_player_stats")]
        return squad, career
    finally:
        conn.close()


def _score_name(words, full, fuzzy):
    name = _norm(full)
    if not name:
        return 0
    if words == name:
        return 1.0
    if len(words) > 1 and len(words[0]) <= 2 and words[1:] == name[-len(words) + 1:]:
        return 0.95 if name[0].startswith(words[0][0]) else 0
    if words == name[-len(words):] and len("".join(words)) >= 3:
        return 0.9
    if fuzzy and len(words[-1]) >= 4:  # small OCR slips, squad only
        ratio = SequenceMatcher(None, words[-1], name[-1]).ratio()
        return ratio * 0.85 if ratio >= 0.8 else 0
    return 0


def make_matcher(squad, career):
    @lru_cache(maxsize=4096)
    def match(text):
        words = _norm(text)
        # Longest suffix first, so a team code before the name is ignored.
        for size in range(min(3, len(words)), 0, -1):
            part = words[-size:]
            for names, fuzzy in ((squad, True), (career, False)):
                scored = [(_score_name(part, n, fuzzy), n) for n in names]
                best = max((s for s, _ in scored), default=0)
                if best:
                    hits = {n for s, n in scored if s == best}
                    return hits.pop() if len(hits) == 1 else None  # ambiguous: don't guess
        return None
    return match


def _lines(result, min_conf):
    """Group OCR boxes into left-to-right text rows."""
    boxes = []
    for points, text, conf in result or []:
        if float(conf) >= min_conf:
            ys = [p[1] for p in points]
            boxes.append((sum(ys) / 4, min(p[0] for p in points), max(ys) - min(ys), text))
    rows = []
    for box in sorted(boxes):
        if rows and abs(box[0] - rows[-1][0][0]) <= 0.5 * box[2]:
            rows[-1].append(box)
        else:
            rows.append([box])
    return [" ".join(b[3] for b in sorted(row, key=lambda b: b[1])) for row in rows]


def parse_lines(lines, match):
    batters, bowler, scores, overs = [], None, [], None
    for line in map(_fix_ocr, lines):
        used = []
        for m in BATTER.finditer(line):
            name = match(m["name"])
            if name and name not in [b[0] for b in batters]:
                batters.append((name, bool(m["pre"] or m["post"])))
                used.append(m.span())
        for m in BOWLER.finditer(line):
            name = match(m["name"])
            if name and not any(a < m.end() and m.start() < b for a, b in used):
                bowler = name
                used.append(m.span())
        for m in SCORE.finditer(line):
            if not any(a <= m.start() < b for a, b in used):
                scores.append((m[2] == "/", int(m[1]), f"{m[1]}/{m[3]}"))
        for pattern in OVERS:
            found = pattern.search(line)
            if found and overs is None:
                overs = found[1]

    # Striker only when exactly one batter carries a readable marker.
    marked = [n for n, has_mark in batters if has_mark]
    striker = marked[0] if len(marked) == 1 else None
    others = [n for n, _ in batters if n != striker]
    return {"striker": striker, "non_striker": others[0] if striker and others else None,
            "batters": [n for n, _ in batters], "bowler": bowler,
            "score_text": max(scores)[2] if scores else None, "overs_text": overs}


def sync_broadcast(video_path, interval_sec=1.5, bottom_frac=0.18, min_conf=0.5, squad_names=()):
    from rapidocr_onnxruntime import RapidOCR

    if not 0.5 <= interval_sec <= 30 or not 0.05 <= bottom_frac <= 0.6:
        raise OCRError("interval_sec must be 0.5-30 and bottom_frac 0.05-0.6.")
    squad, career = load_names()
    # Names supplied for this match replace the stored squad.
    match = make_matcher(list(squad_names) or squad, career)

    cap = cv2.VideoCapture(str(video_path))
    try:
        if not cap.isOpened():
            raise OCRError("Cannot open video (corrupt file or unsupported codec).")
        fps = cap.get(cv2.CAP_PROP_FPS)
        if not math.isfinite(fps) or not 0 < fps <= 1000:
            fps = 25.0
        engine = RapidOCR()
        events, previous, frame_no, next_t, sampled = [], None, 0, 0.0, 0
        while cap.grab():
            # Screen recordings often have a variable frame rate, so prefer real timestamps.
            t = cap.get(cv2.CAP_PROP_POS_MSEC) / 1000 or frame_no / fps
            frame_no += 1
            if t < next_t:
                continue
            next_t = t + interval_sec
            ok, frame = cap.retrieve()
            if not ok:
                continue
            sampled += 1
            crop = frame[int(frame.shape[0] * (1 - bottom_frac)):]
            if crop.shape[1] < 1600:
                scale = 1600 / crop.shape[1]
                crop = cv2.resize(crop, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
            lines = _lines(engine(crop)[0], min_conf)
            parsed = parse_lines(lines, match)
            if any(parsed.values()) and parsed != previous:  # emit changes only
                events.append({"timestamp_sec": round(t, 2), **parsed, "raw_ocr_lines": lines})
                previous = parsed
    finally:
        cap.release()

    if not sampled:
        raise OCRError("No readable frames in video.")
    return {"frames_sampled": sampled, "events": events}
