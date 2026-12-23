// frontend-react/src/components/CricsheetPlayerModal.jsx
import { useEffect } from "react";

const FIELDS = [
  ["matches_played", "Matches played"], ["balls_bowled", "Balls bowled"], ["balls_faced", "Balls faced"],
  ["runs_scored", "Runs scored"], ["wickets_taken", "Wickets taken"], ["avg_workload", "Average workload"],
];

export default function CricsheetPlayerModal({ player, onClose, onLoadToMatch }) {
  useEffect(() => {
    if (!player) return;
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [player, onClose]);

  if (!player) return null;
  const hasBaseline = player.avg_workload != null && Number.isFinite(Number(player.avg_workload));

  return (
    <div className="cpm-back" onClick={onClose}>
      <style>{css}</style>
      <div className="cpm" role="dialog" aria-modal="true" aria-label={player.player_name} onClick={(e) => e.stopPropagation()}>
        <h2>{player.player_name}</h2>
        <small>Cricsheet career totals from your database</small>
        <dl>
          {FIELDS.map(([key, label]) => (
            <div key={key}><dt>{label}</dt><dd>{player[key] ?? "Not available"}</dd></div>
          ))}
        </dl>
        <div className="cpm-actions">
          <button autoFocus onClick={onClose}>Close</button>
          <button className="go" disabled={!hasBaseline} onClick={() => {
            onLoadToMatch({ player_name: player.player_name, x_baseline: Number(player.avg_workload) });
            onClose();
          }}>Load into Match / Set as Baseline</button>
        </div>
      </div>
    </div>
  );
}

const css = `
.ck .cpm-back{position:fixed;inset:0;background:rgba(6,24,58,.55);display:grid;place-items:center;padding:16px;z-index:50}
.ck .cpm{background:#fff;border-radius:10px;padding:18px;width:min(420px,100%);max-height:90vh;overflow:auto}
.ck .cpm dl{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:14px 0}
.ck .cpm dt{color:#5b6b88}.ck .cpm dd{margin:0;font-size:20px;font-weight:700}
.ck .cpm-actions{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px}
.ck .cpm button:disabled{opacity:.5;cursor:not-allowed}
`;
