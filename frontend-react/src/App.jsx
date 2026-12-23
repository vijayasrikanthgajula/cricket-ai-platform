import { useEffect, useState } from "react";
import {
  LayoutDashboard, Video, Activity, ShieldAlert, FileText,
  Upload, Plus, Users, RefreshCw, AlertTriangle, CheckCircle2
} from "lucide-react";
import "./App.css";

const API = "http://127.0.0.1:8000/api/v1";

const POSITIONS = [
  [50, 22], [24, 38], [50, 68], [76, 44],
  [30, 74], [70, 28], [18, 58], [82, 66]
];

export default function App() {
  const [match, setMatch] = useState(null);
  const [players, setPlayers] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [profile, setProfile] = useState(null);
  const [online, setOnline] = useState(false);
  const [activeTab, setActiveTab] = useState("Overview");
  const [activeNav, setActiveNav] = useState("Match Analysis");
  const [videoFile, setVideoFile] = useState(null);
  const [uploadMsg, setUploadMsg] = useState("");
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState("Bowler");
  const [pain, setPain] = useState(0);
  const [injuryType, setInjuryType] = useState("None");

  const [cricsheetQuery, setCricsheetQuery] = useState("");
  const [cricsheetPlayers, setCricsheetPlayers] = useState([]);
  const [totalCricsheetPlayers, setTotalCricsheetPlayers] = useState(13710);

  const searchCricsheet = async (q = cricsheetQuery) => {
    try {
      const res = await fetch(`${API}/cricsheet/players?q=${encodeURIComponent(q)}&limit=8`);
      if (res.ok) {
        const data = await res.json();
        setTotalCricsheetPlayers(data.total_players_in_db);
        setCricsheetPlayers(data.results);
      }
    } catch {}
  };

  const loadOverview = async () => {
    try {
      const res = await fetch(`${API}/matches/1/overview`);
      if (!res.ok) throw new Error();
      const data = await res.json();
      setMatch(data.match);
      setPlayers(data.players);
      setOnline(true);
      if (!selectedId && data.players.length > 0) {
        selectPlayer(data.players[0].id);
      }
    } catch {
      setOnline(false);
    }
  };

  const selectPlayer = async (id) => {
    setSelectedId(id);
    try {
      const res = await fetch(`${API}/players/${id}/full-profile`);
      if (res.ok) setProfile(await res.json());
    } catch {}
  };

  useEffect(() => {
    loadOverview();
    searchCricsheet("");
  }, []);

  const addPlayer = async () => {
    if (!newName.trim()) return;
    await fetch(`${API}/players`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ team_id: 1, name: newName.trim(), role: newRole, is_cold_start: true }),
    });
    setNewName("");
    loadOverview();
  };

  const saveAssessment = async () => {
    if (!selectedId) return;
    await fetch(`${API}/players/${selectedId}/assessments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        assessment_date: new Date().toISOString().split("T")[0],
        injury_type: injuryType || "None",
        pain_score: Number(pain),
        mobility_score: Math.max(0, 100 - Number(pain) * 8),
      }),
    });
    await loadOverview();
    await selectPlayer(selectedId);
  };

  const uploadVideo = async () => {
    if (!videoFile) return;
    setUploadMsg("Uploading to backend...");
    const form = new FormData();
    form.append("file", videoFile);
    const res = await fetch(`${API}/videos/upload`, { method: "POST", body: form });
    const data = await res.json();
    setUploadMsg(`Saved: ${data.filename} (${data.status})`);
  };

  const teamA = players.filter((p) => p.team_id === 1);
  const teamB = players.filter((p) => p.team_id === 2);

  const badgeClass = (cat) =>
    cat === "High" ? "pill high" : cat === "Moderate" ? "pill mod" : "pill low";

  const stressColor = (v) => (v >= 70 ? "#ef4444" : v >= 45 ? "#f59e0b" : "#10b981");

  const stressZones = profile?.thermal_stress
    ? [
        ["Shoulder", Math.round(profile.thermal_stress.shoulder_stress * 100)],
        ["Lower Back", Math.round(profile.thermal_stress.lower_back_stress * 100)],
        ["Left Knee", Math.round(profile.thermal_stress.left_knee_stress * 100)],
        ["Right Knee", Math.round(profile.thermal_stress.right_knee_stress * 100)],
        ["Hamstring", Math.round(profile.thermal_stress.hamstring_stress * 100)],
        ["Ankle", Math.round(profile.thermal_stress.ankle_stress * 100)],
      ]
    : [];

  return (
    <div className="layout">
      {/* Dark Navy Sidebar */}
      <aside className="sidebar">
        <div className="brand">
          <div className="logo-dot">AI</div>
          <div>
            <div className="brand-title">Cricket AI</div>
            <div className="brand-sub">Intelligence Platform</div>
          </div>
        </div>

        <nav className="nav">
          {[
            ["Dashboard", LayoutDashboard],
            ["Match Analysis", Users],
            ["Video Analysis", Video],
            ["Player Analysis", Activity],
            ["Injury Risk", ShieldAlert],
            ["Reports", FileText],
          ].map(([label, Icon]) => (
            <button
              key={label}
              className={`nav-btn ${activeNav === label ? "active" : ""}`}
              onClick={() => setActiveNav(label)}
            >
              <Icon size={17} /> {label}
            </button>
          ))}
        </nav>

        <div className={`status-box ${online ? "online" : "offline"}`}>
          <div className="status-row">
            <span className="status-dot" />
            <strong>{online ? "System Online" : "Backend Offline"}</strong>
          </div>
          <div className="status-sub">
            {online ? "FastAPI + SQLite Connected" : "Start uvicorn on :8000"}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="main">
        {/* Top White Header */}
        <header className="topbar">
          <div>
            <h1>Cricket AI Intelligence Platform</h1>
            <p className="muted">Smarter Insights. Healthier Players. Better Performance.</p>
          </div>
          <div className="topbar-right">
            <span className="match-chip">{match ? `${match.title} (${match.session_type})` : "IND vs AUS (T20)"}</span>
            <button className="icon-btn" onClick={() => { loadOverview(); searchCricsheet(); }} title="Refresh live data">
              <RefreshCw size={16} />
            </button>
          </div>
        </header>

        {/* Dashboard Grid */}
        <div className="grid">
          {/* Left: Team Rosters */}
          <div className="col-stack">
            <section className="card">
              <div className="card-head blue-head">
                <div>
                  <h3>Team A — India Blue</h3>
                  <span>{teamA.length} Players</span>
                </div>
              </div>
              <div className="roster-list">
                {teamA.map((p, i) => (
                  <div
                    key={p.id}
                    className={`player-row ${selectedId === p.id ? "selected" : ""}`}
                    onClick={() => selectPlayer(p.id)}
                  >
                    <span className="idx">{i + 1}</span>
                    <div className="p-info">
                      <div className="p-name">{p.name}</div>
                      <div className="p-role">{p.role}</div>
                    </div>
                    <span className={badgeClass(p.risk_category)}>{p.risk_category}</span>
                  </div>
                ))}
              </div>
              <div className="add-box">
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Net-practice player name..."
                />
                <div className="add-row">
                  <select value={newRole} onChange={(e) => setNewRole(e.target.value)}>
                    <option>Bowler</option>
                    <option>Batsman</option>
                    <option>All-Rounder</option>
                    <option>Wicket-Keeper</option>
                  </select>
                  <button className="primary-btn" onClick={addPlayer}>
                    <Plus size={14} /> Add
                  </button>
                </div>
              </div>
            </section>

            <section className="card">
              <div className="card-head green-head">
                <div>
                  <h3>Team B — Australia Green</h3>
                  <span>{teamB.length} Players</span>
                </div>
              </div>
              <div className="roster-list">
                {teamB.map((p, i) => (
                  <div
                    key={p.id}
                    className={`player-row ${selectedId === p.id ? "selected" : ""}`}
                    onClick={() => selectPlayer(p.id)}
                  >
                    <span className="idx">{i + 1}</span>
                    <div className="p-info">
                      <div className="p-name">{p.name}</div>
                      <div className="p-role">{p.role}</div>
                    </div>
                    <span className={badgeClass(p.risk_category)}>{p.risk_category}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Center: Ground + Video Analysis + Real Cricsheet Explorer */}
          <div className="col-stack">
            <section className="card">
              <div className="card-head-plain">
                <h3>3D Cricket Ground — Live Positioning</h3>
                <div className="win-bar">
                  <span className="win-a">IND {match?.win_prob_team_a ?? 54}%</span>
                  <span className="win-b">AUS {match?.win_prob_team_b ?? 46}%</span>
                </div>
              </div>
              <div className="ground">
                <div className="circle-30" />
                <div className="pitch-strip" />
                {players.map((p, idx) => {
                  const [x, y] = POSITIONS[idx % POSITIONS.length];
                  return (
                    <button
                      key={p.id}
                      className={`marker ${p.team_id === 1 ? "team-a" : "team-b"} ${
                        p.risk_category === "High" ? "pulse-risk" : ""
                      }`}
                      style={{ left: `${x}%`, top: `${y}%` }}
                      onClick={() => selectPlayer(p.id)}
                    >
                      {p.jersey_number || p.id} · {p.name.split(" ")[0]}
                    </button>
                  );
                })}
              </div>
              <div className="legend">
                <span><i className="leg-dot blue" /> Team A Players</span>
                <span><i className="leg-dot green" /> Team B Players</span>
                <span className="muted">Click any player marker to inspect live profile</span>
              </div>
            </section>

            {/* Video Analysis Card */}
            <section className="card">
              <h3>Video Analysis & Upload</h3>
              <div className="upload-area">
                <Upload size={26} color="#2563eb" />
                <p>Select match or net-practice video (MP4, MOV, WebM)</p>
                <input
                  type="file"
                  accept="video/mp4,video/mov,video/webm"
                  onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
                />
                <button className="primary-btn" onClick={uploadVideo} disabled={!videoFile}>
                  Upload Video to Backend
                </button>
                {uploadMsg && <div className="upload-msg">{uploadMsg}</div>}
              </div>
            </section>

            {/* Real Cricsheet Database Explorer (23,661 Matches / 13,710 Players) */}
            <section className="card">
              <div className="card-head-plain">
                <h3>Real Cricsheet Career Explorer ({totalCricsheetPlayers.toLocaleString()} Players)</h3>
                <span className="pill low">Live SQLite</span>
              </div>
              <div className="add-row" style={{ marginBottom: 10 }}>
                <input
                  style={{ flex: 1, padding: "7px 10px", border: "1px solid #cbd5e1", borderRadius: 7, fontSize: 12 }}
                  value={cricsheetQuery}
                  onChange={(e) => setCricsheetQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && searchCricsheet()}
                  placeholder="Search real player (e.g. Bumrah, Kohli, Cummins)..."
                />
                <button className="primary-btn" onClick={() => searchCricsheet()}>
                  Search
                </button>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                  <thead>
                    <tr style={{ textAlign: "left", borderBottom: "1px solid #e2e8f0", color: "#64748b" }}>
                      <th style={{ padding: 6 }}>Player</th>
                      <th style={{ padding: 6 }}>Matches</th>
                      <th style={{ padding: 6 }}>Balls Bowled</th>
                      <th style={{ padding: 6 }}>Wickets</th>
                      <th style={{ padding: 6 }}>Runs</th>
                      <th style={{ padding: 6 }}>Avg Workload</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cricsheetPlayers.map((cp) => (
                      <tr key={cp.player_name} style={{ borderBottom: "1px solid #f1f5f9" }}>
                        <td style={{ padding: 6, fontWeight: 600 }}>{cp.player_name}</td>
                        <td style={{ padding: 6 }}>{cp.matches_played}</td>
                        <td style={{ padding: 6 }}>{cp.balls_bowled}</td>
                        <td style={{ padding: 6 }}>{cp.wickets_taken}</td>
                        <td style={{ padding: 6 }}>{cp.runs_scored}</td>
                        <td style={{ padding: 6 }}>
                          <span className={cp.avg_workload >= 100 ? "pill high" : cp.avg_workload >= 60 ? "pill mod" : "pill low"}>
                            {cp.avg_workload}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* Right: Selected Player Inspector */}
          <aside className="card inspector">
            <h3>Selected Player</h3>
            {!profile ? (
              <p className="muted">Select a player from the ground or roster.</p>
            ) : (
              <>
                <div className="profile-top">
                  <div className="avatar">{profile.player.name.charAt(0)}</div>
                  <div>
                    <div className="profile-name">{profile.player.name}</div>
                    <div className="muted">
                      {profile.player.role} | #{profile.player.jersey_number || "--"}
                    </div>
                  </div>
                  <span className={badgeClass(profile.risk.risk_category)}>
                    {profile.risk.risk_category} Risk
                  </span>
                </div>

                <div className="tabs">
                  {["Overview", "Thermal Stress", "Log Assessment"].map((t) => (
                    <button
                      key={t}
                      className={`tab ${activeTab === t ? "active" : ""}`}
                      onClick={() => setActiveTab(t)}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                {activeTab === "Overview" && (
                  <div className="tab-body">
                    <div className="metric-grid">
                      <div className="metric">
                        <span>Risk Score</span>
                        <strong>{profile.risk.risk_score}/100</strong>
                      </div>
                      <div className="metric">
                        <span>Baseline</span>
                        <strong>{profile.risk.baseline_source === "role_cohort" ? "Role Cohort" : "Personal"}</strong>
                      </div>
                    </div>

                    <div className="rec-box">
                      {profile.tactical.replacement_recommended ? (
                        <AlertTriangle size={16} color="#dc2626" />
                      ) : (
                        <CheckCircle2 size={16} color="#16a34a" />
                      )}
                      <div>
                        <strong>{profile.tactical.recommended_position}</strong>
                        {profile.tactical.suggested_replacement && (
                          <div className="muted">
                            Suggested replacement: <b>{profile.tactical.suggested_replacement}</b>
                          </div>
                        )}
                      </div>
                    </div>

                    <h4>Recent Assessment</h4>
                    {profile.assessments.length > 0 ? (
                      <div className="assess-item">
                        <div><strong>{profile.assessments[0].injury_type}</strong></div>
                        <div className="muted">
                          Pain: {profile.assessments[0].pain_score}/10 · Mobility: {profile.assessments[0].mobility_score}%
                        </div>
                      </div>
                    ) : (
                      <p className="muted">No prior injury history (cold-start / net practice).</p>
                    )}
                  </div>
                )}

                {activeTab === "Thermal Stress" && (
                  <div className="tab-body">
                    <p className="muted">Simulated biomechanical stress heatmap (from pose/workload data).</p>
                    {stressZones.length === 0 ? (
                      <p className="muted">No stress profile recorded yet.</p>
                    ) : (
                      stressZones.map(([label, val]) => (
                        <div key={label} className="stress-row">
                          <div className="stress-label">
                            <span>{label}</span>
                            <strong>{val}%</strong>
                          </div>
                          <div className="bar-bg">
                            <div
                              className="bar-fill"
                              style={{ width: `${val}%`, background: stressColor(val) }}
                            />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {activeTab === "Log Assessment" && (
                  <div className="tab-body">
                    <label className="lbl">Injury / Soreness Type</label>
                    <input value={injuryType} onChange={(e) => setInjuryType(e.target.value)} />
                    <label className="lbl">Reported Pain Score (0–10)</label>
                    <input
                      type="number"
                      min="0"
                      max="10"
                      value={pain}
                      onChange={(e) => setPain(e.target.value)}
                    />
                    <button className="primary-btn full" onClick={saveAssessment}>
                      Save Assessment & Recalculate Risk
                    </button>
                  </div>
                )}
              </>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}