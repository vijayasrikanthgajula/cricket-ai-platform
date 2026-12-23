// frontend-react/src/components/ThermalOverlay.jsx
import { useState } from "react";

// [key, label, marker x, marker y]. Figure faces the viewer, so the player's left is on the right.
const ZONES = [
  ["shoulder_stress", "Shoulder", 68, 52],
  ["lower_back_stress", "Lower Back", 90, 108],
  ["hamstring_stress", "Hamstring", 75, 158],
  ["right_knee_stress", "Right Knee", 77, 188],
  ["left_knee_stress", "Left Knee", 103, 188],
  ["ankle_stress", "Ankle", 101, 242],
];

const read = (profile, key) => {
  const v = profile?.[key];
  return v == null || !Number.isFinite(Number(v)) ? null : Math.min(1, Math.max(0, Number(v)));
};
const tone = (v) => (v == null ? "#9aa8bf" : v >= 0.7 ? "#d92d3a" : v >= 0.45 ? "#e09000" : "#12995a");

export default function ThermalOverlay({ stressProfile, playerName, compact = false }) {
  const [thermal, setThermal] = useState(false);

  return (
    <div className={"tho" + (compact ? " compact" : "")}>
      <style>{css}</style>
      <button aria-pressed={thermal} onClick={() => setThermal(!thermal)}>
        {thermal ? "Normal View" : "Thermal Stress View"}
      </button>
      <div className="tho-fig">
        <svg viewBox="0 0 180 265" role="img" aria-label={`${thermal ? "Stress map" : "Body outline"} for ${playerName || "player"}`}>
          <g stroke="#c3cfe3" strokeLinecap="round" fill="none">
            <circle cx="90" cy="24" r="17" fill="#c3cfe3" stroke="none" />
            <path d="M90 52V122" strokeWidth="44" />
            <path d="M68 52L48 100L42 140M112 52L132 100L138 140" strokeWidth="14" />
            <path d="M78 130L76 188L79 246M102 130L104 188L101 246" strokeWidth="19" />
          </g>
          {ZONES.map(([key, label, x, y]) => {
            const v = read(stressProfile, key);
            return (
              <g key={key}>
                <title>{`${label}: ${v == null ? "no data" : Math.round(v * 100) + "%"}`}</title>
                {thermal && v >= 0.7 && <circle className="tho-pulse" cx={x} cy={y} r="15" fill={tone(v)} />}
                <circle cx={x} cy={y} r="9" fill={thermal ? tone(v) : "#fff"} stroke="#06183a" />
              </g>
            );
          })}
        </svg>
      </div>
      <ul>
        {ZONES.map(([key, label]) => {
          const v = read(stressProfile, key);
          return (
            <li key={key}>
              <i style={{ background: thermal ? tone(v) : "#c3cfe3" }} />
              <span>{label}</span>
              <b>{v == null ? "No data" : Math.round(v * 100) + "%"}</b>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const css = `
.ck .tho{margin-top:10px}
.ck .tho-fig{width:180px;max-width:100%;margin:8px auto}
.ck .tho.compact .tho-fig{width:110px}
.ck .tho ul{list-style:none;padding:0;margin:0}
.ck .tho li{display:flex;align-items:center;gap:6px;padding:2px 0}
.ck .tho li b{margin-left:auto}
.ck .tho li i{width:10px;height:10px;border-radius:50%}
.ck .tho-pulse{opacity:.35;animation:tho-pulse 1.4s ease-in-out infinite}
@keyframes tho-pulse{50%{opacity:.08}}
@media(prefers-reduced-motion:reduce){.ck .tho-pulse{animation:none}}
`;
