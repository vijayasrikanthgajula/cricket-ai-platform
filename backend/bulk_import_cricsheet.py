import json
import sqlite3
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ZIP_PATH = ROOT / "data" / "all_json.zip"
DB_PATH = Path(__file__).resolve().parent / "cricket_ai.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS cricsheet_matches (
    match_id TEXT PRIMARY KEY,
    title TEXT,
    match_type TEXT,
    venue TEXT,
    match_date TEXT,
    team_a TEXT,
    team_b TEXT,
    winner TEXT,
    deliveries INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS cricsheet_player_stats (
    player_name TEXT PRIMARY KEY,
    matches_played INTEGER DEFAULT 0,
    balls_bowled INTEGER DEFAULT 0,
    balls_faced INTEGER DEFAULT 0,
    runs_scored INTEGER DEFAULT 0,
    wickets_taken INTEGER DEFAULT 0,
    avg_workload REAL DEFAULT 0.0
);
CREATE INDEX IF NOT EXISTS idx_cm_type ON cricsheet_matches(match_type);
CREATE INDEX IF NOT EXISTS idx_cm_date ON cricsheet_matches(match_date);
"""


def main(limit: int | None = None):
    if not ZIP_PATH.exists():
        print(f"ERROR: Place all_json.zip at: {ZIP_PATH}")
        return

    conn = sqlite3.connect(str(DB_PATH))
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=OFF;")
    conn.executescript(SCHEMA)

    player_agg: dict[str, list[int]] = {}  # name -> [matches, balls_bowled, balls_faced, runs, wickets]
    match_rows = []
    processed = 0

    with zipfile.ZipFile(ZIP_PATH, "r") as zf:
        json_names = [n for n in zf.namelist() if n.endswith(".json")]
        total = len(json_names)
        print(f"Found {total} JSON matches in {ZIP_PATH.name}")

        for name in json_names:
            if limit and processed >= limit:
                break
            try:
                data = json.loads(zf.read(name).decode("utf-8"))
            except Exception:
                continue

            info = data.get("info", {})
            teams = info.get("teams", ["Team A", "Team B"])
            if len(teams) < 2:
                teams = [teams[0], "Opponent"]

            match_id = Path(name).stem
            match_type = info.get("match_type", "Unknown")
            venue = info.get("venue", "Unknown")
            match_date = (info.get("dates") or [""])[0]
            outcome = info.get("outcome", {})
            winner = outcome.get("winner", "No Result")
            title = f"{teams[0]} vs {teams[1]}"

            seen_players = set()
            deliveries_count = 0

            for inning in data.get("innings", []):
                for over in inning.get("overs", []):
                    for d in over.get("deliveries", []):
                        deliveries_count += 1
                        batter = d.get("batter")
                        bowler = d.get("bowler")
                        runs = d.get("runs", {}).get("batter", 0)
                        wickets = len(d.get("wickets", []))

                        if batter:
                            seen_players.add(batter)
                            row = player_agg.setdefault(batter, [0, 0, 0, 0, 0])
                            row[2] += 1
                            row[3] += runs
                        if bowler:
                            seen_players.add(bowler)
                            row = player_agg.setdefault(bowler, [0, 0, 0, 0, 0])
                            row[1] += 1
                            row[4] += wickets

            for p in seen_players:
                player_agg[p][0] += 1

            match_rows.append((match_id, title, match_type, venue, match_date, teams[0], teams[1], winner, deliveries_count))
            processed += 1

            if processed % 1000 == 0:
                conn.executemany(
                    "INSERT OR REPLACE INTO cricsheet_matches VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    match_rows,
                )
                match_rows.clear()
                conn.commit()
                print(f"Processed {processed}/{total} matches...")

    if match_rows:
        conn.executemany(
            "INSERT OR REPLACE INTO cricsheet_matches VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            match_rows,
        )

    player_rows = []
    for p_name, (m, bb, bf, r, w) in player_agg.items():
        avg_wl = round(((bb * 2.5) + (bf * 0.8)) / max(1, m), 2)
        player_rows.append((p_name, m, bb, bf, r, w, avg_wl))

    conn.executemany(
        "INSERT OR REPLACE INTO cricsheet_player_stats VALUES (?, ?, ?, ?, ?, ?, ?)",
        player_rows,
    )
    conn.commit()
    conn.close()
    print(f"DONE! Imported {processed} matches and {len(player_rows)} unique players into {DB_PATH.name}.")


if __name__ == "__main__":
    main()