import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent.parent.parent / "cricket_ai.db"

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS teams (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    short_code TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS players (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    team_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    jersey_number INTEGER,
    role TEXT NOT NULL,
    age INTEGER DEFAULT 24,
    fitness_status TEXT DEFAULT 'Fit',
    is_cold_start BOOLEAN DEFAULT 0,
    baseline_speed REAL,
    baseline_workload REAL,
    FOREIGN KEY (team_id) REFERENCES teams(id)
);

CREATE TABLE IF NOT EXISTS matches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    team_a_id INTEGER NOT NULL,
    team_b_id INTEGER NOT NULL,
    session_type TEXT DEFAULT 'Match', -- 'ODI', 'T20', 'IPL', 'Net Practice'
    venue TEXT,
    match_date DATE,
    video_path TEXT,
    win_prob_team_a REAL DEFAULT 50.0,
    win_prob_team_b REAL DEFAULT 50.0,
    FOREIGN KEY (team_a_id) REFERENCES teams(id),
    FOREIGN KEY (team_b_id) REFERENCES teams(id)
);

CREATE TABLE IF NOT EXISTS assessments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    player_id INTEGER NOT NULL,
    assessment_date DATE NOT NULL,
    injury_type TEXT DEFAULT 'None',
    pain_score INTEGER DEFAULT 0,
    mobility_score INTEGER DEFAULT 100,
    notes TEXT,
    FOREIGN KEY (player_id) REFERENCES players(id)
);

CREATE TABLE IF NOT EXISTS stress_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    player_id INTEGER NOT NULL,
    match_id INTEGER,
    recorded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    shoulder_stress REAL DEFAULT 0.0,
    lower_back_stress REAL DEFAULT 0.0,
    left_knee_stress REAL DEFAULT 0.0,
    right_knee_stress REAL DEFAULT 0.0,
    hamstring_stress REAL DEFAULT 0.0,
    ankle_stress REAL DEFAULT 0.0,
    overall_workload REAL DEFAULT 0.0,
    FOREIGN KEY (player_id) REFERENCES players(id),
    FOREIGN KEY (match_id) REFERENCES matches(id)
);

CREATE TABLE IF NOT EXISTS risk_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    player_id INTEGER NOT NULL,
    match_id INTEGER,
    risk_score REAL NOT NULL,
    risk_category TEXT NOT NULL,
    comparative_score REAL,
    baseline_source TEXT DEFAULT 'personal', -- 'personal' or 'role_cohort'
    replacement_recommended BOOLEAN DEFAULT 0,
    suggested_replacement_id INTEGER,
    recommended_position TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (player_id) REFERENCES players(id),
    FOREIGN KEY (suggested_replacement_id) REFERENCES players(id)
);
"""


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    conn = get_connection()
    try:
        conn.executescript(SCHEMA_SQL)
        # Seed sample data if empty
        cur = conn.execute("SELECT COUNT(*) FROM teams")
        if cur.fetchone()[0] == 0:
            conn.execute("INSERT INTO teams (name, short_code) VALUES ('India Blue', 'IND'), ('Australia Green', 'AUS')")
            conn.execute(
                """
                INSERT INTO players (team_id, name, jersey_number, role, age, fitness_status, is_cold_start, baseline_speed, baseline_workload)
                VALUES
                (1, 'Jasprit Bumrah', 93, 'Bowler', 31, 'Monitor', 0, 6.2, 65.0),
                (1, 'Mohammed Siraj', 73, 'Bowler', 30, 'Fit', 0, 5.9, 60.0),
                (1, 'Rohit Sharma', 45, 'Batsman', 37, 'Fit', 0, 4.8, 45.0),
                (1, 'Arjun Rao (Net Trainee)', 19, 'Bowler', 20, 'Fit', 1, NULL, NULL),
                (2, 'Pat Cummins', 30, 'Bowler', 31, 'Fit', 0, 6.0, 62.0),
                (2, 'Travis Head', 62, 'Batsman', 31, 'Fit', 0, 5.1, 48.0)
                """
            )
            conn.execute(
                """
                INSERT INTO matches (title, team_a_id, team_b_id, session_type, venue, match_date, win_prob_team_a, win_prob_team_b)
                VALUES ('IND vs AUS — Practice & Match Sim', 1, 2, 'T20', 'Hyderabad', '2026-12-23', 54.0, 46.0)
                """
            )
            conn.execute(
                """
                INSERT INTO assessments (player_id, assessment_date, injury_type, pain_score, mobility_score, notes)
                VALUES
                (1, '2026-12-18', 'Lower Back Tightness', 5, 72, 'Mild stiffness after heavy spell'),
                (2, '2026-12-18', 'None', 1, 94, 'Full mobility cleared'),
                (3, '2026-12-18', 'None', 0, 96, 'Normal workload')
                """
            )
            conn.execute(
                """
                INSERT INTO stress_profiles (player_id, match_id, shoulder_stress, lower_back_stress, left_knee_stress, right_knee_stress, hamstring_stress, ankle_stress, overall_workload)
                VALUES
                (1, 1, 0.72, 0.88, 0.65, 0.50, 0.74, 0.61, 82.0),
                (2, 1, 0.35, 0.32, 0.30, 0.28, 0.33, 0.25, 38.0),
                (3, 1, 0.22, 0.25, 0.30, 0.29, 0.27, 0.20, 31.0),
                (4, 1, 0.55, 0.48, 0.52, 0.45, 0.58, 0.40, 56.0)
                """
            )
        conn.commit()
    finally:
        conn.close()
