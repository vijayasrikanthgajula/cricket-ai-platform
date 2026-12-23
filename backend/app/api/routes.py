from app.services.broadcast_ocr import OCRError, sync_broadcast
from typing import Optional
from fastapi import Form
from app.services.player_tracker import TrackingError, track_players
import shutil
from pathlib import Path
from uuid import uuid4
from fastapi import HTTPException
from app.services.video_segmenter import VideoError, segment_video

UPLOAD_DIR = Path(__file__).resolve().parent.parent.parent / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
import shutil
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, File, HTTPException, UploadFile
from pydantic import BaseModel

from app.core.database import get_connection
from app.services.tactical_engine import (
    compute_risk_score,
    evaluate_player_safety_and_replacement,
)

router = APIRouter(prefix="/api/v1")
UPLOAD_DIR = Path(__file__).resolve().parent.parent.parent / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


class AssessmentCreate(BaseModel):
    assessment_date: str
    injury_type: str = "None"
    pain_score: int = 0
    mobility_score: int = 100
    notes: Optional[str] = ""


class PlayerCreate(BaseModel):
    team_id: int = 1
    name: str
    jersey_number: Optional[int] = None
    role: str = "Bowler"
    age: int = 22
    is_cold_start: bool = True


@router.get("/health")
def health_check():
    return {"status": "online", "service": "Cricket AI Intelligence Platform"}


@router.get("/matches/{match_id}/overview")
def match_overview(match_id: int):
    conn = get_connection()
    try:
        match = conn.execute("SELECT * FROM matches WHERE id = ?", (match_id,)).fetchone()
        if not match:
            raise HTTPException(status_code=404, detail="Match not found")

        players = conn.execute(
            """
            SELECT p.*, s.overall_workload
            FROM players p
            LEFT JOIN stress_profiles s ON s.player_id = p.id
            ORDER BY p.team_id, p.id
            """
        ).fetchall()

        enriched = []
        for p in players:
            assessment = conn.execute(
                "SELECT pain_score, mobility_score, injury_type FROM assessments WHERE player_id = ? ORDER BY assessment_date DESC LIMIT 1",
                (p["id"],),
            ).fetchone()
            pain = assessment["pain_score"] if assessment else 0
            workload = p["overall_workload"] if p["overall_workload"] is not None else 35.0
            risk = compute_risk_score(workload, pain, p["role"], p["baseline_workload"])
            enriched.append({**dict(p), **risk, "pain_score": pain})

        return {"match": dict(match), "players": enriched}
    finally:
        conn.close()


@router.post("/players")
def create_player(payload: PlayerCreate):
    conn = get_connection()
    try:
        cur = conn.execute(
            """
            INSERT INTO players (team_id, name, jersey_number, role, age, is_cold_start)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                payload.team_id,
                payload.name,
                payload.jersey_number,
                payload.role,
                payload.age,
                1 if payload.is_cold_start else 0,
            ),
        )
        conn.commit()
        return {"id": cur.lastrowid, "name": payload.name, "baseline_mode": "role_cohort"}
    finally:
        conn.close()


@router.get("/players/{player_id}/full-profile")
def get_player_full_profile(player_id: int):
    conn = get_connection()
    try:
        player = conn.execute("SELECT * FROM players WHERE id = ?", (player_id,)).fetchone()
        if not player:
            raise HTTPException(status_code=404, detail="Player not found")

        stress = conn.execute(
            "SELECT * FROM stress_profiles WHERE player_id = ? ORDER BY recorded_at DESC LIMIT 1",
            (player_id,),
        ).fetchone()
        assessments = conn.execute(
            "SELECT * FROM assessments WHERE player_id = ? ORDER BY assessment_date DESC",
            (player_id,),
        ).fetchall()

        pain = assessments[0]["pain_score"] if assessments else 0
        workload = stress["overall_workload"] if stress else 35.0
        risk = compute_risk_score(workload, pain, player["role"], player["baseline_workload"])

        # Squad comparison for replacement suggestion
        squad_rows = conn.execute("SELECT * FROM players WHERE team_id = ?", (player["team_id"],)).fetchall()
        squad = []
        for s in squad_rows:
            st = conn.execute(
                "SELECT overall_workload FROM stress_profiles WHERE player_id = ? ORDER BY recorded_at DESC LIMIT 1",
                (s["id"],),
            ).fetchone()
            wl = st["overall_workload"] if st else 35.0
            r = compute_risk_score(wl, 0, s["role"], s["baseline_workload"])
            squad.append({"id": s["id"], "name": s["name"], "role": s["role"], "risk_score": r["risk_score"]})

        tactical = evaluate_player_safety_and_replacement(
            {"id": player["id"], "role": player["role"], "risk_score": risk["risk_score"]},
            squad,
        )

        return {
            "player": dict(player),
            "thermal_stress": dict(stress) if stress else None,
            "assessments": [dict(a) for a in assessments],
            "risk": risk,
            "tactical": tactical,
        }
    finally:
        conn.close()


@router.post("/players/{player_id}/assessments")
def add_assessment(player_id: int, payload: AssessmentCreate):
    conn = get_connection()
    try:
        conn.execute(
            """
            INSERT INTO assessments (player_id, assessment_date, injury_type, pain_score, mobility_score, notes)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                player_id,
                payload.assessment_date,
                payload.injury_type,
                payload.pain_score,
                payload.mobility_score,
                payload.notes,
            ),
        )
        conn.commit()
        return {"status": "saved", "player_id": player_id}
    finally:
        conn.close()


@router.post("/videos/upload")
async def upload_video(file: UploadFile = File(...)):
    dest = UPLOAD_DIR / file.filename
    with dest.open("wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
    return {
        "filename": file.filename,
        "saved_to": str(dest),
        "status": "ready_for_segmentation",
    }

@router.get("/cricsheet/matches")
def search_cricsheet_matches(q: str = "", match_type: str = "", limit: int = 25):
    conn = get_connection()
    try:
        sql = "SELECT * FROM cricsheet_matches WHERE 1=1"
        params = []
        if q.strip():
            sql += " AND (title LIKE ? OR venue LIKE ? OR team_a LIKE ? OR team_b LIKE ?)"
            like = f"%{q.strip()}%"
            params.extend([like, like, like, like])
        if match_type.strip():
            sql += " AND match_type = ?"
            params.append(match_type.strip())
        sql += " ORDER BY match_date DESC LIMIT ?"
        params.append(min(100, max(1, limit)))
        rows = conn.execute(sql, params).fetchall()
        total = conn.execute("SELECT COUNT(*) FROM cricsheet_matches").fetchone()[0]
        return {"total_matches_in_db": total, "results": [dict(r) for r in rows]}
    finally:
        conn.close()


@router.get("/cricsheet/players")
def search_cricsheet_players(q: str = "", limit: int = 25):
    conn = get_connection()
    try:
        sql = "SELECT * FROM cricsheet_player_stats WHERE 1=1"
        params = []
        if q.strip():
            sql += " AND player_name LIKE ?"
            params.append(f"%{q.strip()}%")
        sql += " ORDER BY matches_played DESC LIMIT ?"
        params.append(min(100, max(1, limit)))
        rows = conn.execute(sql, params).fetchall()
        total = conn.execute("SELECT COUNT(*) FROM cricsheet_player_stats").fetchone()[0]
        return {"total_players_in_db": total, "results": [dict(r) for r in rows]}
    finally:
        conn.close()

@router.post("/videos/segment")
def segment_uploaded_video(file: UploadFile = File(...)):
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in {".mp4", ".mov", ".webm"}:
        raise HTTPException(status_code=415, detail="Upload an MP4, MOV or WebM file")
    dest = UPLOAD_DIR / f"{uuid4().hex}{suffix}"
    try:
        with dest.open("wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
        return {"filename": file.filename, **segment_video(dest)}
    except VideoError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    finally:
        dest.unlink(missing_ok=True)


@router.post("/videos/track")
def track_video(file: UploadFile = File(...), start_sec: float = Form(0.0),
                end_sec: Optional[float] = Form(None)):
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in {".mp4", ".mov", ".webm"}:
        raise HTTPException(status_code=415, detail="Upload an MP4, MOV or WebM file")
    dest = UPLOAD_DIR / f"{uuid4().hex}{suffix}"
    try:
        with dest.open("wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
        return track_players(dest, start_sec, end_sec)
    except TrackingError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    finally:
        dest.unlink(missing_ok=True)


@router.post("/videos/ocr-sync")
def ocr_sync(file: UploadFile = File(...), interval_sec: float = Form(1.5),
             bottom_frac: float = Form(0.18), squad: str = Form("")):
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in {".mp4", ".mov", ".webm"}:
        raise HTTPException(status_code=415, detail="Upload an MP4, MOV or WebM file")
    dest = UPLOAD_DIR / f"{uuid4().hex}{suffix}"
    try:
        with dest.open("wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
        names = [n.strip() for n in squad.split(",") if n.strip()]
        return sync_broadcast(dest, interval_sec, bottom_frac, squad_names=names)
    except OCRError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    finally:
        dest.unlink(missing_ok=True)