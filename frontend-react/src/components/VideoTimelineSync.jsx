// frontend-react/src/components/VideoTimelineSync.jsx
import { useEffect, useRef, useState } from "react";

const isAction = (s) => s.label.startsWith("Active");

export default function VideoTimelineSync({ videoUrl, segments = [], onSegmentSelect }) {
  const video = useRef(null);
  const [time, setTime] = useState(0);
  useEffect(() => setTime(0), [videoUrl]);

  const select = (s) => {
    const v = video.current;
    if (v) {
      const seek = () => { v.currentTime = s.start_sec; setTime(s.start_sec); };
      if (v.readyState >= 1) seek();
      else v.addEventListener("loadedmetadata", seek, { once: true });
    }
    if (isAction(s)) onSegmentSelect?.(s);
  };
  const current = (s) => time >= s.start_sec - 0.05 && time < s.end_sec - 0.05;

  return (
    <div className="vts">
      <style>{css}</style>
      <video ref={video} src={videoUrl} controls onTimeUpdate={(e) => setTime(e.target.currentTime)} />
      <div className="vts-bar">
        {segments.map((s) => (
          <button key={s.start_sec} className={(isAction(s) ? "act" : "") + (current(s) ? " now" : "")}
            style={{ flexGrow: s.end_sec - s.start_sec }} onClick={() => select(s)}
            aria-label={`${s.label}, ${s.start_sec} to ${s.end_sec} seconds`} />
        ))}
      </div>
      <div className="vts-chips">
        {segments.map((s) => (
          <button key={s.start_sec} className={current(s) ? "now" : ""} onClick={() => select(s)}>
            {isAction(s) ? "Action" : "Break"} {s.start_sec.toFixed(1)}–{s.end_sec.toFixed(1)} s, motion {s.motion_score}
          </button>
        ))}
      </div>
      {segments.length > 0 && <small>Labels are estimates from motion and grass colour. Check each clip.</small>}
    </div>
  );
}

const css = `
.ck .vts-bar{display:flex;gap:2px;margin:8px 0}
.ck .vts-bar button{flex-basis:0;min-width:4px;height:18px;padding:0;border:0;background:#b9c4d8}
.ck .vts-bar button.act{background:#1668f0}
.ck .vts-bar button.now{box-shadow:inset 0 0 0 3px #ffb020}
.ck .vts-chips{display:flex;flex-wrap:wrap;gap:6px;max-height:130px;overflow:auto}
.ck .vts-chips button.now{border-color:#1668f0;background:#dceaff}
`;
