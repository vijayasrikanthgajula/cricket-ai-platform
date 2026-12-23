# Cricket AI Intelligence Platform

An end-to-end **Computer Vision, Biomechanical Stress Monitoring, and 3D Tactical Synchronization** platform built for both **official matches (ODI, T20, IPL)** and **net practice sessions** (including cold-start players with zero prior injury or match history).

---

## Key Features

1. **Chunked Video Segmenter (`backend/app/services/video_segmenter.py`)**
   - Streams large videos (1 GB+) safely using OpenCV without loading them into RAM.
   - Detects scene cuts and live-play segments while applying a **±2-second safety buffer** so run-ups and follow-throughs are never clipped.
   - Never deletes raw footage; outputs a lightweight JSON list of active timestamps.
2. **Homography & 3D Coordinate Sync (`backend/app/services/homography_sync.py`)**
   - Maps 2D camera pixel coordinates (player feet) to real-world 3D cricket field meters `(X, Y)` using a 4-point pitch homography matrix.
   - Generates a time-indexed JSON timeline locked frame-for-frame to the HTML5 video player.
3. **Thermal-Style Biomechanical Stress Engine (`backend/app/services/tactical_engine.py`)**
   - Converts pose/workload metrics into normalized heat values (`0.0 – 1.0`) for **shoulder, lower back, knees, hamstring, and ankle**.
   - Supports **Net Practice / Cold-Start Players**: when a player has no historical baseline, it automatically uses role-based cohort averages (`Bowler`, `Batsman`, `All-Rounder`, `Wicket-Keeper`) and updates their personal baseline as sessions accumulate.
4. **Safe Replacement & Win Probability Engine**
   - Flags `High` risk players and recommends fit replacements matched by role.
   - Adjusts team win probability based on squad fitness and cumulative stress.
5. **Interactive Dashboard (`frontend/index.html`)**
   - Zero-build preview dashboard with synchronized **2D video player**, **top-down/3D-style ground view**, **Thermal-Style Body Stress SVG**, **Player Inspector Panel**, and **Net Practice / Cold-Start badge**.

---

## Quick Start

### 1. Backend (FastAPI + SQLite)
```bash
cd backend
python -m venv venv
# Windows: venv\Scripts\activate | Mac/Linux: source venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
API docs will be available at: `http://127.0.0.1:8000/docs`

### 2. Frontend Dashboard
Open `frontend/index.html` directly in your browser (or serve it with `npx serve frontend`).

### 3. Push to Your GitHub Repository
```bash
git init
git add .
git commit -m "Initial commit: Complete Cricket AI Intelligence Platform"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

> **Note:** This platform is a supportive sports-monitoring tool. It does not independently diagnose injuries or measure actual skin temperature from standard RGB cameras.
