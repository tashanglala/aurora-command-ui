import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Crosshair, RotateCcw, Volume2 } from "lucide-react";
import { WORDS } from "./learning.js";
import "./hud-panels.css";

// Four answer panels with their own layouts:
//   WordCard         - "WORD OF THE DAY": decoding letter tiles, entry index, field-note readout
//   TaskQueue        - "OPEN TASKS" / "COMPLETED TODAY": mission cards, track filter, hold to complete
//   DeadlineTimeline - "DEADLINES": pins on a past/NOW/future axis with a countdown readout
//   ProgressTelemetry- "PROGRESS": three-ring reactor gauge, 7-day output chart, stat tiles

const DAY = 86400000;
const dayDiff = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / DAY);
const shiftDay = (day, n) => {
  const d = new Date(`${day}T00:00:00`);
  d.setDate(d.getDate() + n);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const pad = (n) => String(n).padStart(2, "0");
const reduceMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function urgency(task, today) {
  if (!task.due) return { tone: "none", label: "NO DATE", days: null };
  const d = dayDiff(task.due, today);
  if (d < 0) return { tone: "late", label: `OVERDUE ${-d}D`, days: d };
  if (d === 0) return { tone: "now", label: "DUE TODAY", days: 0 };
  if (d === 1) return { tone: "soon", label: "TOMORROW", days: 1 };
  return { tone: d <= 7 ? "soon" : "later", label: `IN ${d}D`, days: d };
}

function useCountUp(target, ms = 900) {
  const [value, setValue] = useState(reduceMotion() ? target : 0);
  useEffect(() => {
    if (reduceMotion()) { setValue(target); return undefined; }
    let raf, start;
    const from = 0;
    const step = (t) => {
      start ??= t;
      const k = Math.min(1, (t - start) / ms);
      setValue(Math.round(from + (target - from) * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
}

// Whole panel leans toward the pointer; children sit at different depths for parallax.
function useTilt(max = 6) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduceMotion()) return undefined;
    let raf = 0;
    const move = (event) => {
      const r = el.getBoundingClientRect();
      const tx = (event.clientX - r.left) / r.width - 0.5;
      const ty = (event.clientY - r.top) / r.height - 0.5;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.setProperty("--rx", `${(-ty * max).toFixed(2)}deg`);
        el.style.setProperty("--ry", `${(tx * max * 1.4).toFixed(2)}deg`);
        el.style.setProperty("--gx", `${((tx + 0.5) * 100).toFixed(1)}%`);
        el.style.setProperty("--gy", `${((ty + 0.5) * 100).toFixed(1)}%`);
      });
    };
    const leave = () => {
      cancelAnimationFrame(raf);
      el.style.setProperty("--rx", "0deg");
      el.style.setProperty("--ry", "0deg");
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
    };
  }, []);
  return ref;
}

function Burst() {
  return (
    <span className="hp-burst" aria-hidden="true">
      {Array.from({ length: 16 }, (_, k) => <i key={k} style={{ "--a": `${(k * 360) / 16}deg`, "--d": `${46 + (k % 4) * 22}px` }} />)}
    </span>
  );
}

/* ---------------------------------------------------------------- hold to complete */

function HoldButton({ label, onDone, ms = 650 }) {
  const [hold, setHold] = useState(0);
  const raf = useRef(0);
  const start = useRef(0);
  const stop = () => { cancelAnimationFrame(raf.current); setHold(0); };
  const begin = (event) => {
    if (event.button > 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    start.current = performance.now();
    const tick = (t) => {
      const k = Math.min(1, (t - start.current) / ms);
      setHold(k);
      if (k >= 1) { setHold(0); onDone(); return; }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const c = 2 * Math.PI * 15;
  return (
    <button
      type="button"
      className="hp-hold"
      data-holding={hold > 0}
      aria-label={label}
      title="Hold to complete"
      onPointerDown={begin}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      // keyboard users complete with Enter or Space straight away
      onClick={(event) => { if (event.detail === 0) onDone(); }}
    >
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="15" className="hp-hold-track" />
        <circle cx="18" cy="18" r="15" className="hp-hold-fill" strokeDasharray={`${hold * c} ${c}`} transform="rotate(-90 18 18)" />
      </svg>
      <Check size={14} aria-hidden="true" />
    </button>
  );
}

/* ---------------------------------------------------------------- tasks */

export function TaskQueue({ tasks, done = false, today, onComplete }) {
  const tilt = useTilt();
  const [track, setTrack] = useState("all");
  const [leaving, setLeaving] = useState(() => new Set());
  const tracks = useMemo(() => {
    const counts = new Map();
    for (const t of tasks) counts.set(t.track || "General", (counts.get(t.track || "General") || 0) + 1);
    return [...counts.entries()];
  }, [tasks]);
  const shown = tasks.filter((t) => track === "all" || (t.track || "General") === track);
  const tones = tasks.map((t) => urgency(t, today).tone);
  const count = (tone) => tones.filter((x) => x === tone).length;

  const complete = (id) => {
    setLeaving((set) => new Set(set).add(id));
    setTimeout(() => onComplete(id), reduceMotion() ? 0 : 620);
  };

  if (!tasks.length) {
    return (
      <div className="hp-empty hp-3d" ref={tilt}>
        <span className="hp-radar" aria-hidden="true" />
        <strong>{done ? "NOTHING COMPLETED YET TODAY" : "ALL CLEAR"}</strong>
        <small>{done ? "Finish a task and it lands here." : "No open missions in the queue."}</small>
      </div>
    );
  }

  return (
    <div className="hp-queue hp-3d" ref={tilt}>
      <span className="hp-glare" aria-hidden="true" />
      <div className="hp-queue-top">
        <div className="hp-bignum">
          <strong>{pad(tasks.length)}</strong>
          <span>{done ? "COMPLETED TODAY" : "OPEN MISSIONS"}</span>
        </div>
        <div className="hp-urgency">
          <div className="hp-segbar" aria-hidden="true">
            {tasks.map((t, i) => <i key={t.id} className={`tone-${tones[i]}`} style={{ "--i": i }} />)}
          </div>
          {!done && (
            <ul className="hp-legend">
              <li className="tone-late"><i />Overdue <b>{count("late")}</b></li>
              <li className="tone-now"><i />Today <b>{count("now")}</b></li>
              <li className="tone-soon"><i />Upcoming <b>{count("soon") + count("later")}</b></li>
              <li className="tone-none"><i />No date <b>{count("none")}</b></li>
            </ul>
          )}
        </div>
      </div>

      {tracks.length > 1 && (
        <div className="hp-filter" role="group" aria-label="Filter by track">
          <button type="button" aria-pressed={track === "all"} onClick={() => setTrack("all")}>All <b>{tasks.length}</b></button>
          {tracks.map(([name, n]) => (
            <button type="button" key={name} aria-pressed={track === name} onClick={() => setTrack(name)}>{name} <b>{n}</b></button>
          ))}
        </div>
      )}

      <ol className="hp-missions">
        {shown.slice(0, 8).map((task, i) => {
          const u = urgency(task, today);
          const fill = u.days === null ? 0 : u.days < 0 ? Math.min(10, -u.days) : Math.max(1, 10 - u.days);
          return (
            <li key={task.id} className={`hp-mission tone-${u.tone}`} data-leaving={leaving.has(task.id)} style={{ "--i": i }}>
              <span className="hp-hex" aria-hidden="true">{pad(i + 1)}</span>
              <div className="hp-mission-main">
                <strong>{task.title}</strong>
                <small><span className="hp-track">{task.track || "General"}</span>{task.due && <span>DUE {task.due}</span>}</small>
              </div>
              <div className="hp-meter" aria-label={u.label}>
                <span className="hp-meter-label">{done ? "DONE" : u.label}</span>
                <span className="hp-meter-bars" aria-hidden="true">
                  {Array.from({ length: 10 }, (_, k) => <i key={k} data-on={done || k < fill} />)}
                </span>
              </div>
              {done
                ? <button type="button" className="hp-undo" onClick={() => onComplete(task.id)} aria-label={`Undo ${task.title}`} title="Undo"><RotateCcw size={13} /></button>
                : <HoldButton label={`Hold to complete ${task.title}`} onDone={() => complete(task.id)} />}
              <span className="hp-scan-wrap" aria-hidden="true"><span className="hp-scan" /></span>
              {leaving.has(task.id) && <Burst />}
            </li>
          );
        })}
      </ol>
      {shown.length > 8 && <p className="hp-more">+ {shown.length - 8} more in your plan</p>}
      {!done && <p className="hp-hint">Press and hold <Check size={11} /> to complete a mission</p>}
    </div>
  );
}

/* ---------------------------------------------------------------- deadlines */

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = setInterval(() => setNow(new Date()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}

export function DeadlineTimeline({ tasks, today, onComplete }) {
  const tilt = useTilt(5);
  const dated = useMemo(() => tasks.filter((t) => t.due && !t.done).sort((a, b) => a.due.localeCompare(b.due)), [tasks]);
  const [selected, setSelected] = useState(() => dated[0]?.id ?? null);
  const now = useNow();
  useEffect(() => {
    if (!dated.some((t) => t.id === selected)) setSelected(dated[0]?.id ?? null);
  }, [dated, selected]);

  if (!dated.length) {
    return (
      <div className="hp-empty hp-3d" ref={tilt}>
        <span className="hp-radar" aria-hidden="true" />
        <strong>NO DEADLINES ON THE RADAR</strong>
        <small>Add a due date to a task and it appears on the timeline.</small>
      </div>
    );
  }

  const days = dated.map((t) => dayDiff(t.due, today));
  const min = Math.min(-7, Math.min(...days) - 2);
  const max = Math.max(14, Math.max(...days) + 2);
  const span = max - min;
  const x = (d) => ((d - min) / span) * 100;
  const stack = new Map();
  const pins = dated.map((t, i) => {
    const d = days[i];
    const level = stack.get(d) || 0;
    stack.set(d, level + 1);
    return { task: t, d, level, u: urgency(t, today) };
  });
  const index = Math.max(0, pins.findIndex((p) => p.task.id === selected));
  const current = pins[index];
  const step = (dir) => setSelected(pins[(index + dir + pins.length) % pins.length].task.id);

  // readout
  const midnight = new Date(now); midnight.setHours(24, 0, 0, 0);
  const left = Math.max(0, midnight - now);
  let big, unit;
  if (current.d < 0) { big = pad(-current.d); unit = -current.d === 1 ? "DAY OVERDUE" : "DAYS OVERDUE"; }
  else if (current.d === 0) { big = `${pad(Math.floor(left / 3600000))}:${pad(Math.floor(left / 60000) % 60)}:${pad(Math.floor(left / 1000) % 60)}`; unit = "LEFT TODAY"; }
  else { big = pad(current.d); unit = current.d === 1 ? "DAY LEFT" : "DAYS LEFT"; }

  const groups = [
    ["OVERDUE", pins.filter((p) => p.d < 0)],
    ["TODAY", pins.filter((p) => p.d === 0)],
    ["UPCOMING", pins.filter((p) => p.d > 0)],
  ].filter(([, list]) => list.length);

  const ticks = [];
  for (let d = Math.ceil(min / 7) * 7; d <= max; d += 7) ticks.push(d);

  return (
    <div className="hp-deadlines hp-3d" ref={tilt}>
      <span className="hp-glare" aria-hidden="true" />
      <div
        className="hp-timeline"
        role="listbox"
        aria-label="Deadline timeline"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
          if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
        }}
      >
        {/* a radar floor seen in perspective; deadlines stand on it as light beacons */}
        <div className="hp-floor">
          <div className="hp-zone late" style={{ left: 0, width: `${x(0)}%` }} />
          <div className="hp-zone ahead" style={{ left: `${x(0)}%`, right: 0 }} />
          {Array.from({ length: span + 1 }, (_, k) => (
            <i key={k} className="hp-gridline" data-major={(min + k) % 7 === 0} style={{ left: `${(k / span) * 100}%` }} />
          ))}
          <div className="hp-sweep" />
          <div className="hp-now-line" style={{ left: `${x(0)}%` }}>
            <span className="hp-now-wall" />
          </div>
          {pins.map((p, n) => (
            <div key={p.task.id} className={`hp-pin-spot tone-${p.u.tone}`} data-selected={p.task.id === current.task.id} style={{ left: `${x(p.d)}%`, top: `${58 - p.level * 26}%`, "--n": n }}>
              <span className="hp-pin-ring" />
              <button
                type="button"
                role="option"
                aria-selected={p.task.id === current.task.id}
                className="hp-beacon"
                data-edge={x(p.d) < 22 ? "left" : x(p.d) > 78 ? "right" : undefined}
                onClick={() => setSelected(p.task.id)}
                onMouseEnter={() => setSelected(p.task.id)}
                aria-label={`${p.task.title}, ${p.u.label}`}
              >
                <span className="hp-beam" />
                <i className="hp-gem" />
                <span className="hp-pin-tip">{p.task.title}</span>
              </button>
            </div>
          ))}
        </div>
        {ticks.map((d) => (
          <span key={d} className="hp-tick-label" style={{ left: `${x(d)}%` }}>{d === 0 ? "NOW" : `${d > 0 ? "+" : ""}${d}D`}</span>
        ))}
      </div>

      <div key={current.task.id} className={`hp-readout tone-${current.u.tone}`} aria-live="polite">
        <div className="hp-readout-count">
          <Crosshair size={16} aria-hidden="true" />
          <strong>{big}</strong>
          <span>{unit}</span>
        </div>
        <div className="hp-readout-info">
          <small>TARGET {pad(index + 1)} / {pad(pins.length)} · {current.task.track || "General"}</small>
          <h3>{current.task.title}</h3>
          <p>Due {new Date(`${current.task.due}T00:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
        </div>
        <div className="hp-readout-actions">
          <button type="button" onClick={() => step(-1)} aria-label="Previous deadline"><ChevronLeft size={16} /></button>
          <button type="button" onClick={() => step(1)} aria-label="Next deadline"><ChevronRight size={16} /></button>
          <HoldButton label={`Hold to complete ${current.task.title}`} onDone={() => onComplete(current.task.id)} />
        </div>
      </div>

      <div className="hp-tiles">
        {groups.map(([name, list]) => (
          <section key={name} className="hp-tile-group">
            <h4>{name} <b>{list.length}</b></h4>
            <div>
              {list.slice(0, 6).map((p) => (
                <button type="button" key={p.task.id} style={{ "--i": pins.indexOf(p) }} className={`hp-tile tone-${p.u.tone}`} aria-pressed={p.task.id === current.task.id} onClick={() => setSelected(p.task.id)}>
                  <strong>{p.d === 0 ? "NOW" : pad(Math.abs(p.d))}<small>{p.d === 0 ? "" : p.d < 0 ? "D LATE" : "D"}</small></strong>
                  <span>{p.task.title}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- progress */

const RINGS = [
  { key: "tasks", r: 104, label: "TASKS" },
  { key: "study", r: 82, label: "STUDY" },
  { key: "streak", r: 60, label: "STREAK" },
];

export function ProgressTelemetry({ progress, finished, pending, overdue, stats, today, ciscoPercent, weeklyGoal = 5 }) {
  const tilt = useTilt(7);
  const [focus, setFocus] = useState("tasks");
  const [pinned, setPinned] = useState(null);
  const active = pinned || focus;
  const studyPct = Math.min(100, Math.round((stats.week / weeklyGoal) * 100));
  const streakPct = Math.min(100, Math.round((stats.streak / 7) * 100));
  const values = { tasks: progress, study: studyPct, streak: streakPct };
  const animated = { tasks: useCountUp(progress), study: useCountUp(studyPct), streak: useCountUp(streakPct) };
  const centre = {
    tasks: [`${animated.tasks}%`, `${finished.length} OF ${finished.length + pending.length} TASKS`],
    study: [`${stats.week}/${weeklyGoal}`, "VIDEOS THIS WEEK"],
    streak: [`${stats.streak}D`, "STUDY STREAK"],
  }[active];

  const week = Array.from({ length: 7 }, (_, k) => {
    const day = shiftDay(today, k - 6);
    return { day, n: finished.filter((t) => t.doneOn === day).length };
  });
  const peak = Math.max(1, ...week.map((w) => w.n));
  const doneWeek = week.reduce((s, w) => s + w.n, 0);

  let assessment;
  if (overdue.length) assessment = `${overdue.length} overdue ${overdue.length === 1 ? "mission is" : "missions are"} holding completion at ${progress}%. Clear the oldest first.`;
  else if (!pending.length) assessment = "Every tracked mission is complete. Systems nominal.";
  else if (stats.week === 0) assessment = "No study sessions in 7 days. One short video restarts the study ring.";
  else assessment = `On track. ${pending.length} open ${pending.length === 1 ? "mission" : "missions"}, none overdue.`;

  return (
    <div className="hp-progress hp-3d" ref={tilt}>
      <span className="hp-glare" aria-hidden="true" />
      <div className="hp-reactor-wrap">
        {/* stacked layers at different depths: ticks at the back, rings floating forward, readout in front */}
        <div className="hp-reactor" role="img" aria-label={`Tasks ${progress} percent, study ${studyPct} percent of weekly goal, streak ${stats.streak} days`}>
          <span className="hp-reactor-base" aria-hidden="true" />
          <svg className="hp-layer l-ticks" viewBox="0 0 260 260" aria-hidden="true">
            <circle cx="130" cy="130" r="124" className="hp-r-outline" />
            <g className="hp-r-ticks">
              {Array.from({ length: 72 }, (_, k) => {
                const a = (k / 72) * Math.PI * 2 - Math.PI / 2;
                const on = k / 72 < animated.tasks / 100;
                return <line key={k} x1={130 + Math.cos(a) * 116} y1={130 + Math.sin(a) * 116} x2={130 + Math.cos(a) * (k % 6 ? 120 : 123)} y2={130 + Math.sin(a) * (k % 6 ? 120 : 123)} data-on={on} />;
              })}
            </g>
            <circle cx="130" cy="130" r="44" className="hp-r-spin" />
          </svg>
          {RINGS.map((ring) => {
            const c = 2 * Math.PI * ring.r;
            return (
              <svg
                key={ring.key}
                viewBox="0 0 260 260"
                className={`hp-layer hp-ring ring-${ring.key}`}
                data-active={active === ring.key}
                aria-hidden="true"
              >
                <g
                  onMouseEnter={() => setFocus(ring.key)}
                  onMouseLeave={() => setFocus("tasks")}
                  onClick={() => setPinned(pinned === ring.key ? null : ring.key)}
                >
                  <circle cx="130" cy="130" r={ring.r} className="hp-ring-track" />
                  <circle cx="130" cy="130" r={ring.r} className="hp-ring-fill" strokeDasharray={`${(animated[ring.key] / 100) * c} ${c}`} transform="rotate(-90 130 130)" />
                  <circle cx="130" cy="130" r={ring.r} className="hp-ring-hit" />
                </g>
              </svg>
            );
          })}
          <div className="hp-layer l-centre" aria-hidden="true">
            <strong>{centre[0]}</strong>
            <span>{centre[1]}</span>
          </div>
        </div>
        <div className="hp-ring-keys" role="group" aria-label="Rings">
          {RINGS.map((ring) => (
            <button
              type="button"
              key={ring.key}
              className={`ring-${ring.key}`}
              aria-pressed={active === ring.key}
              onMouseEnter={() => setFocus(ring.key)}
              onMouseLeave={() => setFocus("tasks")}
              onFocus={() => setFocus(ring.key)}
              onClick={() => setPinned(pinned === ring.key ? null : ring.key)}
            >
              <i />{ring.label}<b>{values[ring.key]}%</b>
            </button>
          ))}
        </div>
      </div>

      <div className="hp-telemetry">
        <section className="hp-chart">
          <h4>7-DAY OUTPUT <b>{doneWeek} DONE</b></h4>
          <div className="hp-bars">
            {week.map((w, i) => (
              <div key={w.day} className="hp-bar" data-today={w.day === today} tabIndex={0} aria-label={`${w.day}: ${w.n} completed`}>
                <span className="hp-bar-val">{w.n}</span>
                <i style={{ height: `${Math.max(4, (w.n / peak) * 72)}%`, "--i": i }} data-empty={!w.n} />
                <small>{new Date(`${w.day}T00:00:00`).toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2).toUpperCase()}</small>
              </div>
            ))}
          </div>
        </section>

        <div className="hp-stat-grid">
          <Stat i={0} label="COMPLETED" value={finished.length} of={finished.length + pending.length} />
          <Stat i={1} label="OPEN" value={pending.length} of={finished.length + pending.length} />
          <Stat i={2} label="OVERDUE" value={overdue.length} of={Math.max(1, pending.length)} tone={overdue.length ? "late" : ""} />
          <Stat i={3} label="STUDY VIDEOS" value={stats.total} of={Math.max(10, stats.total)} />
          <Stat i={4} label="STREAK" value={stats.streak} suffix="D" of={7} />
          {ciscoPercent !== undefined
            ? <Stat i={5} label="CISCO" value={ciscoPercent} suffix="%" of={100} />
            : <Stat i={5} label="AVG SESSION" value={stats.avg || 0} suffix="M" of={Math.max(30, stats.avg || 0)} />}
        </div>

        <p className="hp-assess"><span>ASSESSMENT</span>{assessment}</p>
      </div>
    </div>
  );
}

function Stat({ i = 0, label, value, of, suffix = "", tone = "" }) {
  const shown = useCountUp(value, 700);
  const fill = Math.round(Math.min(1, of ? value / of : 0) * 12);
  return (
    <div className={`hp-stat ${tone}`} style={{ "--i": i }}>
      <span>{label}</span>
      <strong>{pad(shown)}{suffix && <small>{suffix}</small>}</strong>
      <i aria-hidden="true">{Array.from({ length: 12 }, (_, k) => <b key={k} data-on={k < fill} />)}</i>
    </div>
  );
}



/* ---------------------------------------------------------------- word of the day */

const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ#%&@";

function useDecode(text, ms = 1100) {
  const [shown, setShown] = useState(reduceMotion() ? text : "");
  useEffect(() => {
    if (reduceMotion()) { setShown(text); return undefined; }
    let raf, start;
    const step = (t) => {
      start ??= t;
      const k = Math.min(1, (t - start) / ms);
      const locked = Math.floor(k * text.length);
      setShown(text.split("").map((ch, i) => (i < locked ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0])).join(""));
      if (k < 1) raf = requestAnimationFrame(step); else setShown(text);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [text, ms]);
  return shown;
}

export function WordCard({ word, today, onSpeak }) {
  const tilt = useTilt(5);
  const shown = useDecode(word.word.toUpperCase());
  const [y, m, d] = today.split("-").map(Number);
  const entry = (Math.floor(Date.UTC(y, m - 1, d) / DAY) % WORDS.length) + 1;
  const letters = word.word.split("");
  return (
    <div className="hp-word hp-3d" ref={tilt}>
      <span className="hp-glare" aria-hidden="true" />
      <div className="hp-word-index" aria-hidden="true">
        <span>LEXICON</span>
        <strong>{pad(entry)}</strong>
        <small>OF {pad(WORDS.length)}</small>
        <i style={{ "--p": `${(entry / WORDS.length) * 100}%` }} />
      </div>
      <div className="hp-word-main">
        <h3 className="hp-word-title" aria-label={word.word}><span aria-hidden="true">{shown}</span></h3>
        <div className="hp-word-tiles" aria-hidden="true">
          {letters.map((ch, i) => <b key={i} style={{ "--i": i }}>{ch.toUpperCase()}</b>)}
          <em>{pad(letters.length)} CHARS</em>
        </div>
        <section className="hp-word-def">
          <h4>DEFINITION</h4>
          <p>{word.meaning}</p>
        </section>
        <section className="hp-word-note">
          <h4>FIELD NOTE</h4>
          <p>{word.line}</p>
        </section>
        <button type="button" className="hp-word-speak" onClick={onSpeak}><Volume2 size={14} aria-hidden="true" />Hear it</button>
      </div>
    </div>
  );
}
