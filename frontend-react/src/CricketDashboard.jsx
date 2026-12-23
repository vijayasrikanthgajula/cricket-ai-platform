"use client";
import { useState, useRef, useEffect } from "react";
import CricsheetPlayerModal from "./components/CricsheetPlayerModal.jsx";
import ThermalOverlay from "./components/ThermalOverlay.jsx";
import VideoTimelineSync from "./components/VideoTimelineSync.jsx";

const API = "http://127.0.0.1:8000/api/v1";

const names = {
  A: ["Arjun Kapoor", "Dev Patel", "Priya Nair", "Rohit Verma", "Sameer Khan", "Vikram Singh", "Karan Mehta", "Ananya Rao", "Rohan Das", "Sneha Iyer", "Aditya Verma", "Rahul Iyer", "Manish Kumar"],
  B: ["Varun Malhotra", "Aarav Singh", "Neha Sharma", "Kabir Khan", "Ishaan Patel", "Raza Ali", "Sanya Desai", "Pranav Joshi", "Shreya Menon", "Ariyan Gupta", "Diya Raj", "Shivam Yadav", "Gautam Roy"],
};
const roles = ["Batsman", "Bowler", "All-Rounder", "Batsman", "Wicket-Keeper", "Bowler", "All-Rounder", "Batsman", "Bowler", "All-Rounder", "Batsman", "Wicket-Keeper", "Bowler"];
const teamName = { A: "Blue Warriors", B: "Red Strikers" };
const initial = ["A", "B"].flatMap((t) =>
  names[t].map((name, i) => ({ id: t + i, team: t, name, role: roles[i], injured: i === 5, pain: i === 5 ? 4 : 0 }))
);
const spots = {
  A: [[50, 34], [50, 62], [33, 44], [20, 38], [14, 66], [66, 70], [37, 73], [50, 82], [27, 55], [72, 56]],
  B: [[50, 12], [26, 22], [72, 20], [69, 39], [83, 33], [78, 52], [87, 58], [61, 26], [38, 18], [83, 73]],
};

// Fallback illustrative rules (used only when backend is offline)
function riskOf(p, balls) {
  if (!p) return { score: 0, level: "Low", factors: [] };
  const bowled = balls.filter((b) => b.bowler === p.id);
  const faced = balls.filter((b) => b.batter === p.id);
  const change = bowled.slice(-6).reduce((s, b) => s + b.change, 0) / Math.max(1, Math.min(6, bowled.length));
  const factors = [
    ["Starting value", p.injured ? 40 : 10],
    ["Bowling load", bowled.length * 2],
    ["Movement change, last 6 balls", Math.round(change * 8)],
    ["Batting load", Math.round(faced.length * 0.5)],
    ["Reported pain", p.pain * 5],
  ];
  const score = Math.min(100, factors.reduce((s, f) => s + f[1], 0));
  const level = score < 35 ? "Low" : score < 65 ? "Moderate" : "High";
  return { score, level, factors };
}
const color = { Low: "#12995a", Moderate: "#c77700", High: "#d92d3a" };

export default function CricketDashboard() {
  const [players, setPlayers] = useState(initial);
  const [sel, setSel] = useState("A0");
  const [balls, setBalls] = useState([]);
  const [bowler, setBowler] = useState("B1");
  const [batter, setBatter] = useState("A0");
  const [video, setVideo] = useState(null);
  const [uploadMsg, setUploadMsg] = useState("");
  const [q, setQ] = useState("");
  const [chat, setChat] = useState([]);
  const [online, setOnline] = useState(false);
  const [profile, setProfile] = useState(null);
  const [cricsheetQuery, setCricsheetQuery] = useState("");
  const [cricsheetPlayers, setCricsheetPlayers] = useState([]);
  const [totalCricsheetPlayers, setTotalCricsheetPlayers] = useState(13710);
  const [modalPlayer, setModalPlayer] = useState(null);
  const [videoSegments, setVideoSegments] = useState([]);
  const [selectedBaseline, setSelectedBaseline] = useState(null);
  const [tracking, setTracking] = useState(false);
  const [trackResult, setTrackResult] = useState(null);
  const [trackFile, setTrackFile] = useState(null);
  const [ocrEvents, setOcrEvents] = useState([]);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [liveSync, setLiveSync] = useState(null);
  const onVideoTimeUpdate = (e) => {
    if (!ocrEvents.length) return;
    const t = e.currentTarget.currentTime;
    let active = null;
    for (const ev of ocrEvents) {
      if (ev.timestamp_sec <= t) active = ev;
      else break;
    }
    if (active) setLiveSync(active);
  };
  const file = useRef(null);

  const loadOverview = async () => {
    try {
      const res = await fetch(`${API}/matches/1/overview`);
      if (!res.ok) throw new Error();
      const data = await res.json();
      setOnline(true);
      const mapped = data.players.map((x) => ({
        id: String(x.id),
        team: x.team_id === 1 ? "A" : "B",
        name: x.name,
        role: x.role,
        injured: x.risk_category === "High",
        pain: x.risk_category === "High" ? 5 : 0,
        riskScore: x.risk_score,
        riskCategory: x.risk_category,
      }));
      if (mapped.length > 0) {
        setPlayers(mapped);
        const firstA = mapped.find((m) => m.team === "A") || mapped[0];
        const firstB = mapped.find((m) => m.team === "B") || mapped[0];
        if (!mapped.some((m) => m.id === sel)) setSel(firstA.id);
        if (!mapped.some((m) => m.id === batter)) setBatter(firstA.id);
        if (!mapped.some((m) => m.id === bowler)) setBowler(firstB.id);
      }
    } catch {
      setOnline(false);
    }
  };

  const searchCricsheet = async (term = cricsheetQuery) => {
    try {
      const res = await fetch(`${API}/cricsheet/players?q=${encodeURIComponent(term)}&limit=10`);
      if (res.ok) {
        const data = await res.json();
        setTotalCricsheetPlayers(data.total_players_in_db ?? 13710);
        setCricsheetPlayers(data.results || []);
      }
    } catch {}
  };

  useEffect(() => {
    loadOverview();
    searchCricsheet("");
  }, []);

  useEffect(() => {
    if (!online || !sel || isNaN(Number(sel))) {
      setProfile(null);
      return;
    }
    fetch(`${API}/players/${sel}/full-profile`)
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => setProfile(d))
      .catch(() => setProfile(null));
  }, [sel, online]);

  const p = players.find((x) => x.id === sel) || players[0];
  const r = riskOf(p, balls);
  const displayScore = profile?.risk?.risk_score ?? p?.riskScore ?? r.score;
  const displayLevel = profile?.risk?.risk_category ?? p?.riskCategory ?? r.level;

  const byId = (id) => players.find((x) => x.id === id) || p;
  const go = (id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });

  const addBall = () => {
    const n = balls.length;
    setBalls([...balls, {
      over: `${Math.floor(n / 6)}.${(n % 6) + 1}`,
      bowler, batter,
      runs: [0, 1, 1, 2, 4, 0, 6][Math.floor(Math.random() * 7)],
      change: +(Math.random() * 2).toFixed(1),
    }]);
    setSel(bowler);
  };

  const addPlayer = async (t) => {
    const name = window.prompt(`Enter new player name for ${teamName[t]}:`);
    if (!name || !name.trim()) return;
    if (online) {
      await fetch(`${API}/players`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          team_id: t === "A" ? 1 : 2,
          name: name.trim(),
          role: "Bowler",
          is_cold_start: true,
        }),
      });
      await loadOverview();
    } else {
      const id = t + players.filter((x) => x.team === t).length;
      setPlayers([...players, { id, team: t, name: name.trim(), role: "Batsman", injured: false, pain: 0 }]);
      setSel(id);
    }
  };

  const update = (patch) => {
    setPlayers(players.map((x) => (x.id === sel ? { ...x, ...patch } : x)));
  };

  const saveAssessment = async () => {
    if (!online || !p || isNaN(Number(p.id))) return;
    await fetch(`${API}/players/${p.id}/assessments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        assessment_date: new Date().toISOString().split("T")[0],
        injury_type: p.injured ? "Reported Injury" : "None",
        pain_score: Number(p.pain),
        mobility_score: Math.max(0, 100 - Number(p.pain) * 8),
      }),
    });
    await loadOverview();
    const res = await fetch(`${API}/players/${p.id}/full-profile`);
    if (res.ok) setProfile(await res.json());
  };

  const upload = async (f) => {
    if (!f) return;
    if (video) URL.revokeObjectURL(video.url);
    setTrackFile(f);
    setTrackResult(null);
    setVideo({ name: f.name, size: (f.size / 1048576).toFixed(1), url: URL.createObjectURL(f) });
    if (online) {
      setUploadMsg("Uploading to FastAPI backend...");
      try {
        const form = new FormData();
        form.append("file", f);
        const res = await fetch(`${API}/videos/upload`, { method: "POST", body: form });
        const data = await res.json();
        setUploadMsg(`Saved on backend: ${data.filename} (${data.status})`);
        try {
          const segForm = new FormData();
          segForm.append("file", f);
          const segRes = await fetch(`${API}/videos/segment`, { method: "POST", body: segForm });
          if (segRes.ok) {
            const segData = await segRes.json();
            setVideoSegments(segData.segments || []);
            setUploadMsg(`Analyzed: ${segData.segments?.length || 0} segments detected (${segData.duration_sec}s)`);
          }
        } catch {}
      } catch {
        setUploadMsg("Upload failed — check FastAPI on :8000");
      }
    } else {
      setUploadMsg("Preview only — start FastAPI backend to upload.");
    }
  };

  const runOcrSync = async () => {
    if (!trackFile || !online) return;
    setOcrLoading(true);
    setUploadMsg("Running Broadcast OCR Scorecard Sync...");
    try {
      const form = new FormData();
      form.append("file", trackFile);
      form.append("interval_sec", "2.0");
      form.append("bottom_frac", "0.18");
      const res = await fetch(`${API}/videos/ocr-sync`, { method: "POST", body: form });
      if (!res.ok) throw new Error((await res.json()).detail || "OCR sync failed");
      const data = await res.json();
      setOcrEvents(data.events || []);
      if (data.events && data.events.length > 0) {
        setLiveSync(data.events[0]);
      }
      setUploadMsg(`OCR Synced: ${data.events?.length || 0} scorecard updates (${data.frames_sampled} frames sampled)`);
    } catch (e) {
      setUploadMsg(`OCR error: ${e.message}`);
    } finally {
      setOcrLoading(false);
    }
  };

  const runTrack = async (seg = null) => {
    if (!trackFile || !online) return;
    setTracking(true);
    setUploadMsg("Running YOLO11 + ByteTrack...");
    try {
      const form = new FormData();
      form.append("file", trackFile);
      if (seg) {
        form.append("start_sec", String(seg.start_sec));
        form.append("end_sec", String(seg.end_sec));
      }
      const res = await fetch(`${API}/videos/track`, { method: "POST", body: form });
      if (!res.ok) throw new Error((await res.json()).detail || "Tracking failed");
      const data = await res.json();
      setTrackResult(data);
      setUploadMsg(`Tracked ${data.players.length} player IDs (${data.frames_processed} frames)`);
    } catch (e) {
      setUploadMsg(`Track error: ${e.message}`);
    } finally {
      setTracking(false);
    }
  };

  const ask = () => {
    if (!q.trim()) return;
    setChat([
      ...chat,
      {
        q,
        a: `Selected: ${p.name} (${p.role}). Current risk: ${displayLevel} (${displayScore}/100).${
          profile?.tactical?.recommended_position ? ` Recommendation: ${profile.tactical.recommended_position}.` : ""
        }`,
      },
    ]);
    setQ("");
  };

  const report = () => {
    const rows = [
      "Player,Team,Indicator,Level",
      ...players.map((x) => {
        const k = riskOf(x, balls);
        return `${x.name},${teamName[x.team]},${x.riskScore ?? k.score},${x.riskCategory ?? k.level}`;
      }),
    ];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv" }));
    a.download = "risk-report.csv";
    a.click();
  };

  const options = (t) =>
    players.filter((x) => x.team === t).map((x) => <option key={x.id} value={x.id}>{x.name}</option>);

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
    <div className="ck">
      <style>{css}</style>
      <header>
        <div>
          <h1>Cricket AI Intelligence Platform</h1>
          <p>Smarter insights. Healthier players. Better performance.</p>
        </div>
        <span style={{ color: online ? "#4ade80" : "#f87171", fontWeight: 600 }}>
          {online ? "● Live FastAPI + SQLite" : "● Backend Offline (Fallback Data)"}
        </span>
      </header>
      <div className="shell">
        <nav>
          {[
            ["Dashboard", "top"],
            ["Teams", "teams"],
            ["Cricsheet DB", "cricsheet"],
            ["Ball by ball", "balls"],
            ["Video analysis", "video"],
            ["Player risk", "player"],
            ["Assistant", "chat"],
          ].map(([l, id]) => (
            <button key={id} onClick={() => go(id)}>{l}</button>
          ))}
          <button onClick={report}>Download report</button>
        </nav>

        <main id="top">
          <aside id="teams">
            {["A", "B"].map((t) => {
              const list = players.filter((x) => x.team === t);
              const hurt = list.filter((x) => x.injured).length;
              return (
                <section key={t}>
                  <div className="row">
                    <h2 className={t}>{teamName[t]}</h2>
                    <button onClick={() => addPlayer(t)}>Add player</button>
                  </div>
                  <small>{list.length} players, {list.length - hurt} fit, {hurt} injured</small>
                  {list.map((x, i) => (
                    <button key={x.id} className={"pl" + (x.id === sel ? " on" : "")} onClick={() => setSel(x.id)}>
                      <span>{i + 1}. {x.name}</span>
                      <em>{x.role}</em>
                      <b style={{ color: x.injured ? color.High : color.Low }}>{x.injured ? "High" : "Fit"}</b>
                    </button>
                  ))}
                </section>
              );
            })}
          </aside>

          <div className="mid">
            <section className="ground">
              <svg viewBox="0 0 100 92" role="img" aria-label="Field positions">
                <ellipse cx="50" cy="47" rx="49" ry="44" fill="#2f7d32" stroke="#fff" strokeWidth=".6" />
                <ellipse cx="50" cy="47" rx="29" ry="26" fill="#3a8f3c" stroke="#fff" strokeDasharray="1.5" strokeWidth=".3" />
                <rect x="46" y="30" width="8" height="36" fill="#d3b47c" />
                <path d="M44 35H56M44 61H56" stroke="#fff" strokeWidth=".4" />
                {["A", "B"].flatMap((t) => players.filter((x) => x.team === t).slice(0, 10).map((x, i) => {
                  const [cx, cy] = spots[t][i % spots[t].length];
                  return (
                    <g key={x.id} onClick={() => setSel(x.id)} style={{ cursor: "pointer" }}>
                      <circle
                        cx={cx}
                        cy={cy}
                        r="2.8"
                        fill={x.injured ? "#d92d3a" : t === "A" ? "#1455d9" : "#c8202f"}
                        stroke={x.id === sel ? "#ffe14d" : "#fff"}
                        strokeWidth={x.id === sel ? 1 : 0.4}
                      />
                      <text x={cx} y={cy + 1} textAnchor="middle" fontSize="2.8" fill="#fff">{i + 1}</text>
                      <text x={cx} y={cy + 6} textAnchor="middle" fontSize="2.4" fill="#fff">{x.name.split(" ")[0]}</text>
                    </g>
                  );
                }))}
              </svg>
              <small>Select a marker to inspect live player workload and injury risk.</small>
            </section>

            {/* Real Cricsheet Database Explorer (23,661 matches / 13,710 players) */}
            <section id="cricsheet">
              <div className="row">
                <h2>Real Cricsheet Career Explorer ({totalCricsheetPlayers.toLocaleString()} players)</h2>
                <small style={{ color: color.Low, fontWeight: 600 }}>Live SQLite</small>
              </div>
              <div className="row">
                <input
                  aria-label="Search Cricsheet player"
                  placeholder="Search real player (e.g. Bumrah, Kohli, Cummins)..."
                  value={cricsheetQuery}
                  onChange={(e) => setCricsheetQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && searchCricsheet()}
                />
                <button className="go" onClick={() => searchCricsheet()}>Search</button>
              </div>
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Player</th>
                      <th>Matches</th>
                      <th>Balls Bowled</th>
                      <th>Wickets</th>
                      <th>Runs</th>
                      <th>Avg Workload</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cricsheetPlayers.map((cp) => (
                      <tr key={cp.player_name} style={{ cursor: "pointer" }} onClick={() => setModalPlayer(cp)}>
                        <td><b>{cp.player_name}</b></td>
                        <td>{cp.matches_played}</td>
                        <td>{cp.balls_bowled}</td>
                        <td>{cp.wickets_taken}</td>
                        <td>{cp.runs_scored}</td>
                        <td style={{ color: cp.avg_workload >= 100 ? color.High : cp.avg_workload >= 60 ? color.Moderate : color.Low, fontWeight: 600 }}>
                          {cp.avg_workload}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section id="balls">
              <h2>Ball-by-ball risk</h2>
              <div className="row wrap">
                <label>Bowler <select value={bowler} onChange={(e) => setBowler(e.target.value)}>{options("B")}</select></label>
                <label>Batter <select value={batter} onChange={(e) => setBatter(e.target.value)}>{options("A")}</select></label>
                <button className="go" onClick={addBall}>Simulate next ball</button>
                <button onClick={() => setBalls([])}>Reset</button>
              </div>
              <div className="scroll">
                <table>
                  <thead><tr><th>Ball</th><th>Bowler</th><th>Batter</th><th>Runs</th><th>Movement change</th><th>Bowler risk</th></tr></thead>
                  <tbody>
                    {balls.map((b, i) => {
                      const k = riskOf(byId(b.bowler), balls.slice(0, i + 1));
                      return (
                        <tr key={i}>
                          <td>{b.over}</td>
                          <td>{byId(b.bowler)?.name}</td>
                          <td>{byId(b.batter)?.name}</td>
                          <td>{b.runs}</td>
                          <td>{b.change}</td>
                          <td style={{ color: color[k.level] }}>{k.score}, {k.level}</td>
                        </tr>
                      );
                    }).reverse()}
                  </tbody>
                </table>
              </div>
              {!balls.length && <small>No deliveries yet. Simulate a ball to start.</small>}
            </section>

            <section id="video">
              <h2>Video analysis</h2>
              <div className="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files[0]); }}>
                <p>Drop a cricket video here (MP4, MOV, WebM)</p>
                <button className="go" onClick={() => file.current.click()}>Choose file</button>
                <input ref={file} type="file" accept="video/*" hidden onChange={(e) => upload(e.target.files[0])} />
              </div>
              {video && (
                <>
                  <VideoTimelineSync
                    videoUrl={video.url}
                    segments={videoSegments}
                    onSegmentSelect={(seg) => setUploadMsg(`Action clip: ${seg.start_sec.toFixed(1)}–${seg.end_sec.toFixed(1)} s (motion ${seg.motion_score})`)}
                  />
                  <p>{video.name}, {video.size} MB</p>
                  {uploadMsg && <small>{uploadMsg}</small>}
                  {online && trackFile && (
                    <div style={{ marginTop: 8 }}>
                      <button className="go" disabled={tracking} onClick={() => runTrack(videoSegments.find((s) => s.label.startsWith("Active")) || { start_sec: 0, end_sec: 5 })}>
                        {tracking ? "Tracking..." : "Track Players (YOLO11 + ByteTrack)"}
                      </button>
                      <button className="go" style={{ marginLeft: 8 }} disabled={ocrLoading} onClick={runOcrSync}>
                        {ocrLoading ? "Scanning Scorecard..." : "Sync Scorecard (OCR)"}
                      </button>
                    </div>
                  )}
                  {liveSync && (
                    <div style={{ marginTop: 10, padding: "10px 12px", background: "#0b1930", color: "#fff", borderRadius: 8, fontSize: 13 }}>
                      <strong>LIVE SYNC ({liveSync.timestamp_sec}s):</strong>{" "}
                      Score: <b>{liveSync.score_text || "—"}</b>{" "}
                      {liveSync.overs_text ? `(${liveSync.overs_text} ov)` : ""} |{" "}
                      Batting: <b>{liveSync.striker ? `${liveSync.striker}*` : "—"}</b>
                      {liveSync.non_striker ? ` & ${liveSync.non_striker}` : ""} |{" "}
                      Bowling: <b>{liveSync.bowler || "—"}</b>
                    </div>
                  )}
                  {trackResult && (
                    <div className="scroll" style={{ marginTop: 8 }}>
                      <table>
                        <thead>
                          <tr>
                            <th>ID</th><th>Shot</th><th>Frames</th>
                            <th>Avg Speed (px/s)</th><th>Peak Speed</th><th>Peak Accel</th>
                          </tr>
                        </thead>
                        <tbody>
                          {trackResult.players.map((pl) => (
                            <tr key={pl.track_id}>
                              <td><b>#{pl.track_id}</b></td>
                              <td>{pl.shot}</td>
                              <td>{pl.frames_seen}</td>
                              <td>{pl.avg_speed}</td>
                              <td>{pl.peak_speed}</td>
                              <td>{pl.peak_acceleration}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </section>
          </div>

          <aside>
            <section id="player">
              <h2>{p?.name}</h2>
              <small>{teamName[p?.team]}, {p?.role}</small>
              <div className="score" style={{ color: color[displayLevel] }}>
                {displayScore}<i>/100</i>
              </div>
              <b style={{ color: color[displayLevel] }}>{displayLevel} concern</b>
              <div className="bar">
                <div style={{ width: `${Math.min(100, displayScore)}%`, background: color[displayLevel] }} />
              </div>

              {profile?.tactical?.recommended_position && (
                <div className="row" style={{ marginTop: 8 }}>
                  <span>Recommendation</span>
                  <b>{profile.tactical.recommended_position}</b>
                </div>
              )}

              <ThermalOverlay stressProfile={profile?.thermal_stress} playerName={p?.name} />
              {selectedBaseline && (
                <small style={{ display: "block", marginTop: 6, color: "#1455d9" }}>
                  Active Cricsheet baseline: <b>{selectedBaseline.player_name}</b> ({selectedBaseline.x_baseline})
                </small>
              )}

              <label>Reported pain: {p?.pain}/10
                <input type="range" min="0" max="10" value={p?.pain || 0} onChange={(e) => update({ pain: +e.target.value })} />
              </label>
              <label>
                <input type="checkbox" checked={!!p?.injured} onChange={(e) => update({ injured: e.target.checked })} /> Existing injury
              </label>
              {online && (
                <button className="go" style={{ width: "100%", marginTop: 8 }} onClick={saveAssessment}>
                  Save assessment to SQLite
                </button>
              )}
              <p className="note">A monitoring indicator, not an injury probability or a medical diagnosis.</p>
            </section>

            <section>
              <h2>Match rules (T20)</h2>
              <ul>
                <li>11 players in each playing side</li>
                <li>Overs 1–6: at most 2 fielders outside the circle</li>
                <li>Overs 7–20: at most 5 fielders outside the circle</li>
              </ul>
            </section>

            <section id="chat">
              <h2>Cricket assistant</h2>
              {chat.map((m, i) => (
                <div key={i}><p><b>{m.q}</b></p><p>{m.a}</p></div>
              ))}
              <div className="row">
                <input
                  aria-label="Question"
                  placeholder="Ask about a player"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && ask()}
                />
                <button className="go" onClick={ask}>Send</button>
              </div>
            </section>
      <CricsheetPlayerModal
        player={modalPlayer}
        onClose={() => setModalPlayer(null)}
        onLoadToMatch={(b) => setSelectedBaseline(b)}
      />

          </aside>
        </main>
      </div>
    </div>
  );
}

const css = `
.ck{font-family:system-ui,sans-serif;font-size:13px;background:#eef3fb;color:#10213f;min-height:100vh}
.ck *{box-sizing:border-box}
.ck h1{font-size:20px;margin:0;font-weight:700}
.ck h2{font-size:15px;margin:0 0 6px;font-weight:700}
.ck h2.A{color:#1455d9}.ck h2.B{color:#c8202f}
.ck header{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;padding:12px 20px;background:#06183a;color:#fff}
.ck header p{margin:2px 0 0;opacity:.8}
.ck .shell{display:flex;align-items:stretch}
.ck nav{width:160px;flex:none;background:#06183a;padding:8px}
.ck nav button{display:block;width:100%;text-align:left;background:none;border:0;color:#fff;padding:10px}
.ck nav button:hover{background:#1668f0}
.ck main{flex:1;min-width:0;display:grid;grid-template-columns:290px minmax(0,1fr) 270px;gap:12px;padding:12px;align-items:start}
.ck section{background:#fff;border:1px solid #d8e2f1;border-radius:8px;padding:12px;margin-bottom:12px}
.ck button{cursor:pointer;border:1px solid #c5d4ec;background:#fff;color:inherit;border-radius:5px;padding:6px 10px;font:inherit}
.ck button.go{background:#1668f0;border-color:#1668f0;color:#fff}
.ck button:focus-visible{outline:3px solid #ffb020}
.ck input:not([type]),.ck select{font:inherit;padding:6px;border:1px solid #c5d4ec;border-radius:5px;min-width:0}
.ck input:not([type]){flex:1}
.ck .row{display:flex;justify-content:space-between;align-items:center;gap:8px;margin:5px 0}
.ck .wrap{flex-wrap:wrap;justify-content:flex-start}
.ck .pl{display:grid;grid-template-columns:1fr 80px 44px;width:100%;text-align:left;border:0;border-bottom:1px solid #edf1f8;border-radius:0;padding:5px 2px;font-size:12px}
.ck .pl.on{background:#dceaff}
.ck .pl em{font-style:normal;color:#5b6b88}
.ck .ground{background:#06183a;color:#fff}
.ck svg,.ck video{width:100%;display:block}
.ck .scroll{overflow:auto;max-height:260px}
.ck table{width:100%;border-collapse:collapse;white-space:nowrap}
.ck th,.ck td{text-align:left;padding:5px 8px;border-bottom:1px solid #edf1f8}
.ck .drop{border:2px dashed #9dbbec;border-radius:8px;text-align:center;padding:14px;margin-bottom:8px}
.ck .score{font-size:44px;font-weight:700}
.ck .score i{font-size:14px;font-style:normal;color:#5b6b88}
.ck .bar{height:8px;background:#e6ecf5;border-radius:4px;margin:8px 0}
.ck .bar div{height:100%;border-radius:4px}
.ck label{display:block;margin-top:8px}
.ck input[type=range]{width:100%}
.ck .note{background:#fff6e0;padding:8px;border-radius:5px}
.ck ul{padding-left:18px;margin:0;list-style:disc}
@media(max-width:1150px){.ck main{grid-template-columns:1fr}.ck .mid{order:-1}}
@media(max-width:700px){.ck .shell{display:block}.ck nav{width:auto;display:flex;overflow:auto}.ck nav button{white-space:nowrap;width:auto}}
`;


