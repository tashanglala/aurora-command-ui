import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity, ArrowRight, AudioLines, Bell, Check, CheckCircle2, ChevronRight,
  CircleHelp, Clock3, Code2, Command, Fingerprint, Headphones, Keyboard,
  LayoutDashboard, LockKeyhole, Mic, MicOff, Moon, Plus, Power, Radar,
  Send, Shield, ShieldCheck, Sparkles, Terminal, Trash2, Volume2, VolumeX,
  X, BookOpen, ExternalLink, Flame, GitBranch, Link2, PlayCircle, RefreshCw,
} from "lucide-react";
import {
  CURRICULUM, STORE, agoText, daysSince, fetchRepos, levelProgress, load, pickNext,
  paceNudge, paceStats, repoInsights, save, sessionMinutes, wordOfTheDay,
} from "./learning.js";
import "./styles.css";

// Keep the storage key from AURORA's original uploaded project so existing tasks survive.
const STORAGE_KEY = "aurora.v2.missions";
const WELCOME_TASKS = [
  { id: 1, title: "Review cybersecurity lab notes", track: "Cybersecurity", due: "", done: false },
  { id: 2, title: "Finish web studio landing page", track: "Web development", due: "", done: false },
  { id: 3, title: "Plan weekly roadmap", track: "Career", due: "", done: true },
];
const PRESETS = ["What should I watch now?", "What are my tasks?", "Show my deadlines", "How is my progress?", "Give me insight on my projects", "What can you do?"];
const isHttp = (url) => /^https?:\/\//i.test(url || "");

function openUrl(url) {
  if (!isHttp(url)) return false;
  const win = window.open(url, "_blank");
  if (win) { try { win.opener = null; } catch { /* cross-origin */ } }
  return Boolean(win);
}

function localDay() {
  const date = new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function readTasks() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (Array.isArray(saved)) {
      return saved.map((task) => ({
        ...task,
        track: task.track || "Cybersecurity",
        due: task.due || "",
      }));
    }
  } catch {
    // Fall through to demo data when there are no saved tasks.
  }
  return WELCOME_TASKS.map((task) => ({ ...task, due: localDay() }));
}

function normalize(text) {
  return String(text)
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9\s:-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// The dashboard stays hidden until the user says: "Aurora, I'm here, wake up".
const isWakeCommand = (text) => /\baurora\b/.test(text) && /\b(im|i am|i m) (here|hear)\b/.test(text) && /\bwake ?up\b/.test(text);
const isSleepCommand = (text) => /\b(sleep aurora|aurora sleep|go to sleep aurora|aurora go to sleep|aurora standby)\b/.test(text);
const formattedDate = (date) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });

function AuroraOrb({ phase = "sleep", onClick, size = "large" }) {
  return (
    <button type="button" className={`aurora-orb ${phase} ${size}`} onClick={onClick}
      aria-label="Toggle AURORA microphone" title="Click to enable or disable microphone">
      <span className="orb-ambient" />
      <span className="orbit orbit-a" />
      <span className="orbit orbit-b" />
      <span className="orbit orbit-c" />
      <span className="orb-halo" />
      <span className="orb-disk">
        <span className="orb-cloud" />
        <span className="orb-inside-ring" />
        <span className="orb-center"><AudioLines size={size === "large" ? 36 : 27} strokeWidth={1.4} /></span>
      </span>
      <span className="orb-crosshair a" /><span className="orb-crosshair b" />
    </button>
  );
}

function PanelTitle({ eyebrow, title, icon: Icon, accessory }) {
  return (
    <div className="panel-heading">
      <div className="heading-icon"><Icon size={16} strokeWidth={1.7} /></div>
      <div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2></div>
      {accessory && <div className="heading-accessory">{accessory}</div>}
    </div>
  );
}

const HUD_MS = 22000; // how long an answer card stays on screen

const dayDiff = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
const localDayPlus = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const byDue = (a, b) => (a.due || "9999").localeCompare(b.due || "9999");

function dueTag(task, today) {
  if (!task.due) return ["NO DATE", "none"];
  const d = dayDiff(task.due, today);
  if (d < 0) return [`OVERDUE ${-d}D`, "late"];
  if (d === 0) return ["TODAY", "now"];
  if (d === 1) return ["TOMORROW", "soon"];
  return [`IN ${d}D`, "later"];
}

function HudFrame({ title, tag, onClose, children }) {
  return (
    <section className="hud-card">
      <i className="hud-corner tr" /><i className="hud-corner bl" /><span className="hud-scan" />
      <div className="hud-head"><span>// {title}</span><span className="hud-tag">{tag}<button type="button" onClick={onClose} aria-label="Dismiss"><X size={12} /></button></span></div>
      {children}
      <span className="hud-timer" style={{ animationDuration: `${HUD_MS}ms` }} />
    </section>
  );
}

// Aurora's voice: always one consistent female English voice, chosen once.
const FEMALE_PREFS = [/aria/i, /jenny/i, /michelle/i, /\bana\b/i, /sonia/i, /libby/i, /zira/i, /hazel/i, /susan/i, /samantha/i, /karen/i, /moira/i, /tessa/i, /google us english/i, /female/i];
const MALE_NAMES = /\b(david|mark|guy|ryan|george|james|richard|alex|daniel|fred|tom|eric|brian|christopher|roger|steffan|thomas|oliver|liam|davis)\b/i;

function pickFemaleVoice(voices, wanted) {
  if (wanted) {
    const chosen = voices.find((v) => v.name === wanted);
    if (chosen) return chosen;
  }
  const english = voices.filter((v) => /^en/i.test(v.lang) && !MALE_NAMES.test(v.name));
  for (const pattern of FEMALE_PREFS) {
    const match = english.find((v) => pattern.test(v.name));
    if (match) return match;
  }
  return null;
}

// Short chunks avoid Chrome's bug where long speech silently stops.
function splitSpeech(text) {
  const parts = text.match(/[^.!?]+[.!?]*\s*/g) || [text];
  const chunks = [];
  let current = "";
  for (const part of parts) {
    if ((current + part).length > 170 && current) { chunks.push(current.trim()); current = part; }
    else current += part;
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

// Turn a YouTube watch/playlist link into an embeddable player URL (null for search pages).
function embedUrl(url) {
  try {
    const u = new URL(url);
    if (!/(^|\.)youtube\.com$/.test(u.hostname)) return null;
    const list = u.searchParams.get("list");
    const v = u.searchParams.get("v");
    if (u.pathname === "/watch" && v) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(v)}?autoplay=1&rel=0`;
    if (u.pathname === "/playlist" && list) return `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(list)}&autoplay=1&rel=0`;
  } catch { /* not a URL */ }
  return null;
}

function App() {
  const [awake, setAwake] = useState(false);
  const [tasks, setTasks] = useState(readTasks);
  const [section, setSection] = useState("overview");
  const [listening, setListening] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState("Microphone off");
  const [transcript, setTranscript] = useState("");
  const [showWakeInput, setShowWakeInput] = useState(false);
  const [wakeText, setWakeText] = useState("");
  const [commandText, setCommandText] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDate, setTaskDate] = useState(localDay());
  const [taskTrack, setTaskTrack] = useState("Cybersecurity");
  const [clock, setClock] = useState(new Date());
  const [watch, setWatch] = useState(() => load(STORE.watch, { history: [] }));
  const [links, setLinks] = useState(() => ({
    github: "tashanglala", voiceName: "", cisco: "", linkedin: "", ciscoCourse: "", ciscoPercent: "", remindMin: 30,
    ...load(STORE.links, {}),
  }));
  const [gh, setGh] = useState(() => load(STORE.gh, null));
  const [ghStatus, setGhStatus] = useState("");
  const [voices, setVoices] = useState([]);
  const [voiceLabel, setVoiceLabel] = useState("");
  const [playerClosed, setPlayerClosed] = useState(false);
  const [blockedLink, setBlockedLink] = useState(null);
  const [hud, setHud] = useState(null);
  const [caption, setCaption] = useState(null);
  const [showLog, setShowLog] = useState(false);
  const [messages, setMessages] = useState([
    { author: "aurora", text: "Ready when you are. Say “Aurora, I’m here, wake up” after enabling your microphone." },
  ]);

  const recognitionRef = useRef(null);
  const micWantedRef = useRef(false);
  const speakingRef = useRef(false);
  const mutedRef = useRef(false);
  const restartTimerRef = useRef(null);
  const commandHandlerRef = useRef(() => {});
  const logsEndRef = useRef(null);
  const remindRef = useRef(() => {});
  const voiceRef = useRef(null);
  const speechIdRef = useRef(0);
  const utteranceRef = useRef(null);
  const logRef = useRef(null);
  const hudTimerRef = useRef(null);
  const captionTimerRef = useRef(null);

  const today = localDay();
  const pending = tasks.filter((task) => !task.done);
  const finished = tasks.filter((task) => task.done);
  const dueToday = pending.filter((task) => task.due === today);
  const overdue = pending.filter((task) => task.due && task.due < today);
  const finishedToday = finished.filter((task) => task.doneOn === today);
  const progress = tasks.length ? Math.round((finished.length / tasks.length) * 100) : 0;
  const todayLabel = clock.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  const word = wordOfTheDay(today);
  const stats = paceStats(watch.history);
  const levelInfo = levelProgress(watch.history);
  const openSession = watch.history.find((entry) => !entry.finishedAt);
  const recentWatch = [...watch.history].reverse().slice(0, 6);
  const playerSrc = openSession && !playerClosed ? embedUrl(openSession.url) : null;
  const hasSide = Boolean(hud || playerSrc || (blockedLink && !playerSrc));
  const planList = [...pending].sort(byDue);
  const insight = gh ? repoInsights(gh.repos) : null;
  const setLink = (key, value) => setLinks((current) => ({ ...current, [key]: value }));

  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks)); }, [tasks]);
  useEffect(() => { save(STORE.watch, watch); }, [watch]);
  useEffect(() => { save(STORE.links, links); }, [links]);
  useEffect(() => { if (gh) save(STORE.gh, gh); }, [gh]);
  useEffect(() => {
    const minutes = Number(links.remindMin);
    if (!minutes) return undefined;
    const timer = setInterval(() => remindRef.current(), minutes * 60000);
    return () => clearInterval(timer);
  }, [links.remindMin]);
  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTo({ top: log.scrollHeight, behavior: "smooth" });
  }, [messages, awake, section, showLog]);
  useEffect(() => () => { clearTimeout(hudTimerRef.current); clearTimeout(captionTimerRef.current); }, []);
  useEffect(() => {
    const synth = window.speechSynthesis;
    if (!synth) return undefined;
    const refresh = () => {
      const list = synth.getVoices();
      setVoices(list.filter((v) => /^en/i.test(v.lang)));
      voiceRef.current = pickFemaleVoice(list, links.voiceName);
      setVoiceLabel(voiceRef.current ? voiceRef.current.name : "");
    };
    refresh();
    synth.addEventListener("voiceschanged", refresh);
    return () => synth.removeEventListener("voiceschanged", refresh);
  }, [links.voiceName]);
  useEffect(() => { mutedRef.current = muted; }, [muted]);
  useEffect(() => () => {
    micWantedRef.current = false;
    clearTimeout(restartTimerRef.current);
    recognitionRef.current?.abort();
    window.speechSynthesis?.cancel();
  }, []);

  function report(text, author = "aurora", link) {
    setMessages((items) => [...items.slice(-29), { author, text, link }]);
  }

  function resumeRecognition() {
    clearTimeout(restartTimerRef.current);
    if (!micWantedRef.current || speakingRef.current || !recognitionRef.current) return;
    restartTimerRef.current = setTimeout(() => {
      if (!micWantedRef.current || speakingRef.current || !recognitionRef.current) return;
      try { recognitionRef.current.start(); }
      catch { /* The browser may already be listening. */ }
    }, 700);
  }

  function showHud(type, extra = {}) {
    clearTimeout(hudTimerRef.current);
    setHud({ type, key: Date.now(), ...extra });
    hudTimerRef.current = setTimeout(() => setHud(null), HUD_MS);
  }

  function closeHud() {
    clearTimeout(hudTimerRef.current);
    setHud(null);
  }

  function showCaption(text) {
    clearTimeout(captionTimerRef.current);
    setCaption({ text, key: Date.now() });
    captionTimerRef.current = setTimeout(() => setCaption(null), Math.min(14000, 5000 + text.length * 55));
  }

  function say(text, link) {
    report(text, "aurora", link);
    showCaption(text);
    if (mutedRef.current || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    const id = speechIdRef.current + 1;
    speechIdRef.current = id;
    window.speechSynthesis.cancel();
    speakingRef.current = true;
    setSpeaking(true);
    clearTimeout(restartTimerRef.current);
    if (micWantedRef.current) {
      try { recognitionRef.current?.abort(); } catch { /* Recognition was not started. */ }
    }
    const chunks = splitSpeech(text);
    let index = 0;
    let watchdog = null;
    const finish = () => {
      if (speechIdRef.current !== id) return;
      clearTimeout(watchdog);
      speakingRef.current = false;
      setSpeaking(false);
      resumeRecognition();
    };
    const next = () => {
      if (speechIdRef.current !== id) return;
      if (index >= chunks.length) { finish(); return; }
      const utterance = new SpeechSynthesisUtterance(chunks[index]);
      index += 1;
      const voice = voiceRef.current;
      if (voice) { utterance.voice = voice; utterance.lang = voice.lang; } else utterance.lang = "en-US";
      utterance.rate = 1;
      utterance.pitch = 1.05;
      utterance.volume = 1;
      utterance.onend = next;
      utterance.onerror = (event) => {
        if (event.error === "interrupted" || event.error === "canceled") return;
        next();
      };
      utteranceRef.current = utterance; // keep a reference so the browser can't garbage-collect it mid-speech
      try { window.speechSynthesis.resume(); window.speechSynthesis.speak(utterance); }
      catch { finish(); }
    };
    watchdog = setTimeout(finish, Math.min(120000, 5000 + text.length * 90));
    setTimeout(() => { if (speechIdRef.current === id) next(); }, 80);
  }

  function wake() {
    if (awake) return;
    setAwake(true);
    setShowWakeInput(false);
    const hour = new Date().getHours();
    const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
    say(`${greeting}. AURORA online. You have ${pending.length} unfinished tasks, ${overdue.length} overdue and ${dueToday.length} due today. Word of the day: ${word.word}. ${word.line}`);
  }

  function sleep() {
    if (!awake) return;
    setAwake(false);
    setTranscript("");
    closeHud();
    setCaption(null);
    setSection("overview");
    say("Entering standby mode. I'll respond when you say: Aurora, I'm here, wake up.");
  }

  function addTask(title, due = today, track = "Cybersecurity") {
    const cleaned = title.trim();
    if (!cleaned) return;
    setTasks((items) => [...items, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, title: cleaned, due, track, done: false }]);
  }

  function toggleTask(id) {
    setTasks((items) => items.map((task) => task.id === id
      ? { ...task, done: !task.done, doneOn: task.done ? undefined : localDay() }
      : task));
  }

  function watchNext() {
    if (openSession) {
      setPlayerClosed(false);
      const playable = Boolean(embedUrl(openSession.url));
      const ok = playable ? true : openUrl(openSession.url);
      if (!ok) setBlockedLink({ url: openSession.url, title: openSession.title });
      say(`You're still on ${openSession.title}. ${playable ? "Playing it here." : ok ? "Reopening it." : "Use the link to continue."} Say "I finished the video" when you're done.`, openSession.url);
      return;
    }
    const { level, item, review } = pickNext(watch.history);
    setWatch((current) => ({
      history: [...current.history, { id: item.id, title: item.title, level: level.name, url: item.url, startedAt: Date.now() }],
    }));
    setPlayerClosed(false);
    const playable = Boolean(embedUrl(item.url));
    const ok = playable ? true : openUrl(item.url);
    if (!ok) setBlockedLink({ url: item.url, title: item.title });
    const what = item.kind === "search" ? `YouTube results for ${item.title}` : item.title;
    say(`${review ? "Review pick. " : ""}${level.name}. ${playable ? "Playing" : ok ? "Opening" : "Ready:"} ${what}. Say "I finished the video" when you're done so I can track your pace.${ok ? "" : " Your browser blocked the pop-up, so use the link."}`, item.url);
  }

  function finishWatch() {
    if (!openSession) { say("You don't have a video in progress. Ask me what to watch."); return; }
    const finishedAt = Date.now();
    const history = watch.history.map((entry) => (entry === openSession ? { ...entry, finishedAt } : entry));
    setWatch({ history });
    setBlockedLink(null);
    const minutes = sessionMinutes({ ...openSession, finishedAt });
    const next = paceStats(history, finishedAt);
    showHud("pace");
    say(`Logged: ${openSession.title}, about ${minutes} ${minutes === 1 ? "minute" : "minutes"}. That's ${next.week} finished in the last 7 days and a ${next.streak} day streak.`);
  }

  function paceReport() {
    showHud("pace");
    if (!stats.total) { say(`No videos logged yet. ${paceNudge(stats)}`); return; }
    say(`You've finished ${stats.total} ${stats.total === 1 ? "video" : "videos"}, ${stats.week} in the last 7 days, averaging about ${stats.avg} ${stats.avg === 1 ? "minute" : "minutes"} each, with a ${stats.streak} day streak. ${levelInfo.text} ${paceNudge(stats)}`);
  }

  function remindNow() {
    showHud("tasks");
    const open = pending;
    if (!open.length) { say("Nothing unfinished. All tracked tasks are complete."); return; }
    say(`You have ${open.length} unfinished tasks${overdue.length ? `, ${overdue.length} overdue` : ""}. Next up: ${open.slice(0, 4).map((task) => task.title).join(", ")}.`);
  }

  async function refreshGithub() {
    const user = links.github.trim();
    if (!user) return { error: "Add your GitHub username in Projects & links first." };
    setGhStatus("Loading from GitHub…");
    try {
      const repos = await fetchRepos(user);
      const data = { user, fetchedAt: Date.now(), repos };
      setGh(data);
      setGhStatus("");
      return { data };
    } catch (err) {
      const message = err?.message || "Could not reach GitHub.";
      setGhStatus(message);
      return { error: message };
    }
  }

  async function projectInsight() {
    say("Checking your public GitHub repositories…");
    const fresh = gh && gh.user === links.github.trim() && Date.now() - gh.fetchedAt < 3600000;
    const { data, error } = fresh ? { data: gh } : await refreshGithub();
    if (!data) { say(error); return; }
    const result = repoInsights(data.repos);
    showHud("repos");
    say(`${result.headline} ${result.tips.slice(0, 3).join(" ")} This is based on public repository details, not a review of your code.`, `https://github.com/${data.user}`);
  }

  function openLink(kind) {
    const url = kind === "github" ? (links.github.trim() ? `https://github.com/${links.github.trim()}` : "") : links[kind];
    const label = { github: "GitHub", cisco: "Cisco", linkedin: "LinkedIn" }[kind];
    if (!url) { say(`Add your ${label} link in Projects & links first.`); return; }
    const ok = openUrl(url);
    say(ok ? `Opening ${label}.` : `Your browser blocked the pop-up. Use the link for ${label}.`, url);
  }

  function ciscoReport() {
    showHud("progress");
    if (!links.ciscoCourse) { say("I don't have your Cisco progress yet. Add the course name and percent in Projects & links."); return; }
    say(`Cisco ${links.ciscoCourse}: ${links.ciscoPercent || 0} percent, as you last entered it.`, isHttp(links.cisco) ? links.cisco : undefined);
  }

  function processCommand(input, source = "typed") {
    const raw = input.trim();
    if (!raw) return;
    let q = normalize(raw);
    if (source === "voice" && awake) q = q.replace(/^(hey |ok |okay )?aurora\b ?/, "");
    setTranscript("");

    // When sleeping, no other command is executed (including task changes).
    // Ambient speech heard by the microphone is ignored and never logged.
    if (!awake) {
      if (isWakeCommand(q)) { report(raw, "you"); wake(); }
      else if (source !== "voice") { report(raw, "you"); report("Standby: waiting for “Aurora, I’m here, wake up”."); }
      return;
    }
    if (source === "voice" && !q) { setVoiceMessage("Listening for your command"); return; }
    report(raw, "you");
    if (isSleepCommand(q)) { sleep(); return; }
    if (isWakeCommand(q)) { say("Already online. What would you like to do?"); return; }

    if (/\b(what should i watch|what to watch|watch something|recommend a video|video to watch|something to watch)\b/.test(q)) { watchNext(); return; }
    if (/^(?:im |i am |i have |ive |i )?(?:finished|done|completed) (?:watching|the video|with the video|this video)/.test(q)) { finishWatch(); return; }
    if (/\b(my pace|pace report|how fast am i|watch progress|learning pace)\b/.test(q)) { paceReport(); return; }
    if (/\b(word of the day|motivate me|motivation)\b/.test(q)) { showHud("word"); say(`Word of the day: ${word.word}. ${word.meaning} ${word.line}`); return; }
    if (/\b(remind me|what did i miss|unfinished|havent finished|not done yet)\b/.test(q)) { remindNow(); return; }
    const open = q.match(/^open (github|linkedin|cisco)\b/);
    if (open) { openLink(open[1]); return; }
    if (/\b(cisco)\b/.test(q)) { ciscoReport(); return; }
    if (/\b(insights?|my projects?|my repos|my repositories|github)\b/.test(q)) { projectInsight(); return; }

    const add = q.match(/^(?:add|create) (?:a )?(?:task|mission|to do|todo)(?: to| called| named)? (.+)$/);
    if (add) {
      const rawAdd = raw.match(/^(?:add|create) (?:a )?(?:task|mission|to ?do)(?: to| called| named)? (.+)$/i);
      const title = (rawAdd ? rawAdd[1] : add[1]).replace(/[.!?]+$/, "");
      let due = today;
      let text = title;
      const when = text.match(/\s+(?:due|by)\s+(today|tomorrow|next week|in (\d+) days?)$/i);
      if (when) {
        text = text.slice(0, when.index).trim();
        const key = when[1].toLowerCase();
        due = key === "today" ? today : key === "tomorrow" ? localDayPlus(1) : key === "next week" ? localDayPlus(7) : localDayPlus(Number(when[2]));
      }
      addTask(text, due);
      showHud("tasks");
      say(`Added your task: ${text}${due !== today ? `, due ${formattedDate(due)}` : ""}.`);
      return;
    }
    const complete = q.match(/^(?:complete|finish|mark) (.+?)(?: as done| as complete)?$/);
    if (complete) {
      const target = pending.find((task) => normalize(task.title).includes(complete[1]));
      if (target) { toggleTask(target.id); showHud("tasks"); say(`Mission complete: ${target.title}.`); }
      else say("I couldn't find a matching open task.");
      return;
    }
    if (/\b(deadlines?|due|overdue)\b/.test(q)) {
      showHud("deadlines");
      const dueList = [...overdue, ...dueToday];
      say(dueList.length ? `You have ${dueList.length} urgent deadlines: ${dueList.map((task) => task.title).join(", ")}.` : "No tasks are overdue or due today.");
      return;
    }
    if (/\b(progress|how am i doing|status report)\b/.test(q)) {
      showHud("progress");
      say(`Your task completion rate is ${progress} percent. ${finished.length} completed and ${pending.length} remaining.${stats.total ? ` You have finished ${stats.total} study videos.` : ""}${links.ciscoCourse ? ` Cisco ${links.ciscoCourse}: ${links.ciscoPercent || 0} percent.` : ""}`);
      return;
    }
    if (/\b(accomplish|finished today|completed today)\b/.test(q)) {
      showHud("tasks", { mode: "done" });
      say(finishedToday.length ? `Today you finished: ${finishedToday.map((task) => task.title).join(", ")}.` : "No tasks have been marked completed today yet.");
      return;
    }
    if (/\b(time|date|day is it)\b/.test(q)) {
      showHud("clock");
      say(`It's ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}, ${todayLabel}.`);
      return;
    }
    if (/\b(help|what can you do)\b/.test(q)) {
      showHud("help");
      say("I can read your tasks, deadlines and progress, add or finish tasks, suggest a cybersecurity video and track your pace, give a word of the day, remind you of unfinished tasks, and give insight on your GitHub projects. Try: What should I watch now? Or: I finished the video. Or: Give me insight on my projects.");
      return;
    }
    if (/\b(tasks?|missions?|schedule|today|to do|todos?)\b/.test(q)) {
      showHud("tasks");
      say(pending.length ? `You have ${pending.length} open tasks: ${pending.slice(0, 6).map((task) => task.title).join(", ")}.` : "All tracked tasks are complete. Excellent work.");
      return;
    }
    if (source === "voice") {
      setMessages((items) => (items[items.length - 1]?.text === raw ? items.slice(0, -1) : items));
      setVoiceMessage(`Heard “${raw}”, but it wasn't a command. Say “help” for options.`);
      return;
    }
    say("I can help with your missions, deadlines, and progress. Say 'help' to hear the available commands. Full AI chat isn't connected yet.");
  }
  // SpeechRecognition callbacks live outside React's render cycle. Always use the latest state.
  commandHandlerRef.current = processCommand;
  remindRef.current = () => {
    const open = tasks.filter((task) => !task.done);
    if (!open.length) return;
    const late = open.filter((task) => task.due && task.due < localDay()).length;
    const text = `Reminder: ${open.length} unfinished task${open.length === 1 ? "" : "s"}${late ? `, ${late} overdue` : ""}. Next: ${open.slice(0, 3).map((task) => task.title).join(", ")}.`;
    if (awake) say(text);
    else if ("Notification" in window && Notification.permission === "granted") new Notification("AURORA", { body: text });
  };

  function disableMicrophone() {
    micWantedRef.current = false;
    setMicOn(false);
    clearTimeout(restartTimerRef.current);
    const current = recognitionRef.current;
    recognitionRef.current = null;
    try { current?.abort(); } catch { /* May already be stopped. */ }
    setListening(false);
    setTranscript("");
    setVoiceMessage("Microphone off");
  }

  function enableMicrophone() {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceMessage("This browser doesn't support speech recognition. Use the text command option.");
      return;
    }
    const recognizer = new Recognition();
    recognizer.lang = "en-US";
    recognizer.continuous = true;
    recognizer.interimResults = true;
    recognizer.maxAlternatives = 1;
    micWantedRef.current = true;
    setMicOn(true);
    recognitionRef.current = recognizer;
    setVoiceMessage("Requesting microphone permission…");
    recognizer.onstart = () => {
      if (recognitionRef.current !== recognizer) return;
      setListening(true);
      setVoiceMessage("Microphone active — listening for AURORA");
    };
    recognizer.onresult = (event) => {
      for (let index = event.resultIndex; index < event.results.length; index++) {
        const result = event.results[index];
        const text = result[0]?.transcript?.trim() || "";
        if (result.isFinal && text) commandHandlerRef.current(text, "voice");
        else if (text) setTranscript(text);
      }
    };
    recognizer.onerror = (event) => {
      if (["not-allowed", "service-not-allowed", "audio-capture", "network"].includes(event.error)) {
        const errors = {
          "not-allowed": "Microphone blocked. Allow access in Edge/Chrome and try again.",
          "service-not-allowed": "Browser speech recognition service is unavailable.",
          "audio-capture": "No microphone detected. Check Windows microphone settings.",
          network: "Browser speech recognition could not connect to its service. Text commands still work.",
        };
        micWantedRef.current = false;
        setMicOn(false);
        recognitionRef.current = null;
        setListening(false);
        setTranscript("");
        setVoiceMessage(errors[event.error]);
      }
    };
    recognizer.onend = () => {
      if (recognitionRef.current !== recognizer) return;
      setListening(false);
      if (micWantedRef.current && !speakingRef.current) resumeRecognition();
    };
    try { recognizer.start(); }
    catch { disableMicrophone(); setVoiceMessage("Unable to start the microphone. Try again or type a command."); }
  }

  const microphoneToggle = () => {
    if (micWantedRef.current) disableMicrophone();
    else enableMicrophone();
  };
  const orbPhase = speaking ? "speaking" : listening ? "listening" : awake ? "awake" : "sleep";

  const renderHud = () => {
    if (!hud) return null;
    const frame = (title, tag, body) => <HudFrame key={hud.key} title={title} tag={tag} onClose={closeHud}>{body}</HudFrame>;
    const taskRows = (list) => list.slice(0, 6).map((task, i) => {
      const [label, tone] = dueTag(task, today);
      return (
        <div className="hud-row" key={task.id}>
          <span className="hud-idx">{String(i + 1).padStart(2, "0")}</span>
          <div className="hud-main"><strong>{task.title}</strong><small>{task.track}</small></div>
          <span className={`hud-chip ${tone}`}>{label}</span>
          {!task.done && <button type="button" className="hud-check" onClick={() => toggleTask(task.id)} aria-label={`Complete ${task.title}`}><Check size={13} /></button>}
        </div>
      );
    });
    const more = (list) => (list.length > 6 ? <p className="hud-more">+ {list.length - 6} MORE IN YOUR PLAN</p> : null);

    switch (hud.type) {
      case "tasks": {
        const done = hud.mode === "done";
        const list = done ? finishedToday : planList;
        return frame(done ? "COMPLETED TODAY" : "OPEN TASKS", `${list.length} ${done ? "DONE" : "OPEN"}`,
          <div className="hud-body">{list.length ? <>{taskRows(list)}{more(list)}</> : <p className="hud-empty">{done ? "NOTHING COMPLETED YET TODAY" : "ALL CLEAR · NO OPEN TASKS"}</p>}</div>);
      }
      case "deadlines": {
        const urgent = [...overdue, ...dueToday].sort(byDue);
        const upcoming = pending.filter((t) => t.due && t.due > today).sort(byDue).slice(0, 3);
        return frame("DEADLINES", `${overdue.length} OVERDUE · ${dueToday.length} TODAY`,
          <div className="hud-body">
            {urgent.length ? taskRows(urgent) : <p className="hud-empty">NOTHING OVERDUE OR DUE TODAY</p>}
            {upcoming.length > 0 && <><p className="hud-sub">NEXT UP</p>{taskRows(upcoming)}</>}
          </div>);
      }
      case "progress": {
        const circ = 2 * Math.PI * 52;
        return frame("PROGRESS", "LIVE",
          <div className="hud-body hud-progress">
            <svg viewBox="0 0 120 120" className="hud-gauge" role="img" aria-label={`${progress} percent complete`}>
              <circle cx="60" cy="60" r="52" className="g-track" />
              <circle cx="60" cy="60" r="52" className="g-fill" strokeDasharray={`${(progress / 100) * circ} ${circ}`} transform="rotate(-90 60 60)" />
              <text x="60" y="68" textAnchor="middle">{progress}%</text>
            </svg>
            <div className="hud-stats">
              <div><span>COMPLETED</span><strong>{finished.length}</strong></div>
              <div><span>OPEN</span><strong>{pending.length}</strong></div>
              <div><span>OVERDUE</span><strong className={overdue.length ? "warn" : ""}>{overdue.length}</strong></div>
              <div><span>STUDY VIDEOS</span><strong>{stats.total}</strong></div>
              <div><span>STREAK</span><strong>{stats.streak}D</strong></div>
              {links.ciscoCourse && <div><span>CISCO</span><strong>{links.ciscoPercent || 0}%</strong></div>}
            </div>
          </div>);
      }
      case "pace":
        return frame("STUDY PACE", levelInfo.current ? levelInfo.current.name.toUpperCase() : "ALL LEVELS DONE",
          <div className="hud-body">
            <div className="hud-statgrid">
              <div><strong>{stats.total}</strong><span>FINISHED</span></div>
              <div><strong>{stats.week}</strong><span>LAST 7 DAYS</span></div>
              <div><strong>{stats.avg || "–"}</strong><span>AVG MIN</span></div>
              <div><strong>{stats.streak}</strong><span>DAY STREAK</span></div>
            </div>
            <p className="hud-note">{levelInfo.text}</p>
            <p className="hud-note dim">{paceNudge(stats)}</p>
          </div>);
      case "word":
        return frame("WORD OF THE DAY", todayLabel.toUpperCase(),
          <div className="hud-body hud-word"><h3>{word.word}</h3><p className="hud-meaning">{word.meaning}</p><p className="hud-line">{word.line}</p></div>);
      case "repos": {
        if (!insight) return frame("PROJECTS", "NO DATA", <div className="hud-body"><p className="hud-empty">COULD NOT LOAD GITHUB DATA</p></div>);
        return frame("PROJECT INSIGHT", `${gh.repos.length} REPOS`,
          <div className="hud-body">
            <p className="hud-note">{insight.headline}</p>
            <ul className="hud-tips">{insight.tips.slice(0, 3).map((tip) => <li key={tip}>{tip}</li>)}</ul>
            {insight.sorted.slice(0, 4).map((repo) => <div className="hud-row" key={repo.name}><div className="hud-main"><strong>{repo.name}</strong><small>{repo.language || "–"}</small></div><span className="hud-chip later">{agoText(daysSince(repo.pushedAt)).toUpperCase()}</span></div>)}
          </div>);
      }
      case "clock":
        return frame("TIME", todayLabel.toUpperCase(),
          <div className="hud-body hud-clock">{clock.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>);
      case "help":
        return frame("COMMANDS", "SAY OR TYPE",
          <div className="hud-body hud-help">{["What should I watch now?", "What are my tasks?", "Show my deadlines", "How is my progress?", "Give me insight on my projects", "Word of the day", "I finished the video", "Add task study Wireshark due tomorrow"].map((text) => <button type="button" key={text} onClick={() => processCommand(text)}>{text}</button>)}</div>);
      default:
        return null;
    }
  };

  return (
    <div className={`aurora-app ${awake ? "is-awake" : "is-asleep"}`}>
      <div className="global-noise" aria-hidden="true" />
      <div className="starfield" aria-hidden="true" />
      {!awake ? (
        <main className="sleep-screen">
          <div className="sleep-topline"><span className="brand-square"><Fingerprint size={18} /></span><span>AURORA <span className="muted">/ PERSONAL INTELLIGENCE</span></span><span className="sleep-version">INTERFACE 02.0</span></div>
          <div className="sleep-focus">
            <div className="sleep-kicker"><span className="status-dot" /> ASSISTANT IN STANDBY</div>
            <AuroraOrb phase={orbPhase} onClick={microphoneToggle} />
            <h1>AURORA<span className="title-period">.</span></h1>
            <p className="sleep-intro">Your command center is one wake phrase away.</p>
            <p className="sleep-quote">“Aurora, I’m here, wake up”</p>
            <div className="sleep-controls">
              <button className={`primary-action ${micOn ? "active" : ""}`} onClick={microphoneToggle}>
                {micOn ? <Mic size={18} /> : <MicOff size={18} />}
                {micOn ? "Disable microphone" : "Enable microphone"}
              </button>
              <button className="ghost-action" onClick={() => setShowWakeInput((open) => !open)}><Keyboard size={17} /> Type wake phrase</button>
            </div>
            {showWakeInput && (
              <form className="wake-entry" onSubmit={(e) => { e.preventDefault(); processCommand(wakeText); setWakeText(""); }}>
                <input value={wakeText} onChange={(e) => setWakeText(e.target.value)} placeholder="Aurora, I'm here, wake up" aria-label="Wake phrase" autoFocus />
                <button type="submit" aria-label="Submit wake command"><ArrowRight size={18} /></button>
              </form>
            )}
            <p className="voice-hint" role="status"><span className={listening ? "live-indicator" : "quiet-indicator"} />{speaking ? "Aurora is speaking" : voiceMessage}</p>
            {transcript && <p className="heard-text">Hearing: {transcript}</p>}
          </div>
          <div className="sleep-bottom"><span><LockKeyhole size={14} /> Your tasks are stored on this device</span><span><Activity size={14} /> Cyber / Web / Career</span></div>
        </main>
      ) : (
        <div className="workspace">
          <header className="workspace-topbar">
            <div className="workspace-brand"><span className="brand-square"><Fingerprint size={19} /></span><span className="brand-name">AURORA<span>.</span></span><span className="brand-divider" /><span className="work-label">PERSONAL COMMAND CENTER</span></div>
            <div className="workspace-top-right"><span className="online-pill"><span className="status-dot" /> ASSISTANT ONLINE</span><span className="date-chip">{clock.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}<small>{todayLabel}</small></span><button className="icon-square sleep-button" aria-label="Put Aurora to sleep" title="Sleep Aurora" onClick={sleep}><Moon size={18} /></button></div>
          </header>

          <div className="hud-columns">
            <aside className="plan-sidebar">
              <nav className="side-nav-row" aria-label="Workspace navigation">
                {[
                  { id: "overview", label: "Overview", icon: LayoutDashboard },
                  { id: "missions", label: "My missions", icon: CheckCircle2 },
                  { id: "learning", label: "Learning tracks", icon: Shield },
                  { id: "learn", label: "Study & pace", icon: PlayCircle },
                  { id: "links", label: "Projects & links", icon: GitBranch },
                ].map(({ id, label, icon: Icon }) => (
                  <button key={id} type="button" className={`nav-icon ${section === id ? "selected" : ""}`} onClick={() => setSection(id)} title={label} aria-label={label}><Icon size={18} /></button>
                ))}
              </nav>
              <div className="side-section">
                <div className="side-label">// ADD TO PLAN</div>
                <form className="add-form" onSubmit={(e) => { e.preventDefault(); addTask(taskTitle, taskDate, taskTrack); setTaskTitle(""); }}>
                  <input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="What will you do?" required aria-label="New task" />
                  <div className="date-chips">{[["Today", 0], ["Tomorrow", 1], ["+7 days", 7]].map(([label, n]) => <button type="button" key={label} className={taskDate === localDayPlus(n) ? "on" : ""} onClick={() => setTaskDate(localDayPlus(n))}>{label}</button>)}</div>
                  <div className="add-row">
                    <input type="date" value={taskDate} onChange={(e) => setTaskDate(e.target.value)} aria-label="Deadline" />
                    <select value={taskTrack} onChange={(e) => setTaskTrack(e.target.value)} aria-label="Category"><option>Cybersecurity</option><option>Web development</option><option>Career</option></select>
                  </div>
                  <button type="submit" className="add-submit"><Plus size={15} /> Add to plan</button>
                </form>
              </div>
              <div className="side-section grow">
                <div className="side-label">// PLAN <span>{pending.length} OPEN · {finished.length} DONE</span></div>
                <div className="plan-list">
                  {planList.length ? planList.map((task) => {
                    const [label, tone] = dueTag(task, today);
                    return (
                      <div className="plan-row" key={task.id}>
                        <button type="button" className="plan-check" onClick={() => toggleTask(task.id)} aria-label={`Complete ${task.title}`}><Check size={12} /></button>
                        <div><strong>{task.title}</strong><small><span className={`hud-chip ${tone}`}>{label}</span> {task.track}</small></div>
                        <button type="button" className="plan-del" onClick={() => setTasks((current) => current.filter((item) => item.id !== task.id))} aria-label={`Delete ${task.title}`}><Trash2 size={13} /></button>
                      </div>
                    );
                  }) : <p className="plan-empty">Nothing planned. Add something above.</p>}
                </div>
              </div>
            </aside>

            <main className="main-column">
              {section !== "overview" && (<div className="page-title"><div><div className="page-kicker">AURORA / {section.toUpperCase()}</div><h1>{({ missions: "Mission planner", learning: "Learning tracks", learn: "Study & pace", links: "Projects & links" })[section] || "Intelligence overview"}</h1><p>Stay focused. Build skills. Track what matters.</p></div><span className="page-label"><Activity size={15} /> PERSONAL OPERATIONS</span></div>)}
              {section === "overview" && (
                <section className={`hud-stage ${hasSide ? "has-card" : ""}`}>
                  <div className="hud-core">
                    <div className="hud-orb-wrap">
                      <span className="hud-ticks" /><span className="hud-ring r1" /><span className="hud-ring r2" />
                      <AuroraOrb phase={orbPhase} size={hasSide ? "medium" : "large"} onClick={microphoneToggle} />
                    </div>
                    <div className="hud-state">{speaking ? "RESPONDING" : listening ? "LISTENING" : "STANDING BY"}</div>
                    <p className="hud-heard">{transcript ? `“${transcript}”` : "\u00a0"}</p>
                    {caption && <p className="hud-caption" key={caption.key}>{caption.text}</p>}
                  </div>
                  {hasSide && (
                    <div className="hud-side">
                      {blockedLink && !playerSrc && (
                        <section className="hud-card hud-alert"><i className="hud-corner tr" /><i className="hud-corner bl" />
                          <div className="hud-head"><span>// POP-UP BLOCKED</span></div>
                          <p className="hud-note">Allow pop-ups for this site once and Aurora will open YouTube herself next time.</p>
                          <button type="button" className="hud-action" onClick={() => { openUrl(blockedLink.url); setBlockedLink(null); }}><ExternalLink size={13} /> Open {blockedLink.title}</button>
                        </section>
                      )}
                      {playerSrc && (
                        <section className="hud-card hud-player"><i className="hud-corner tr" /><i className="hud-corner bl" />
                          <div className="hud-head"><span>// NOW PLAYING · {openSession.level.toUpperCase()}</span><span className="hud-tag"><button type="button" onClick={() => openUrl(openSession.url)} aria-label="Open on YouTube"><ExternalLink size={12} /></button><button type="button" onClick={finishWatch} aria-label="Mark finished"><Check size={12} /></button><button type="button" onClick={() => setPlayerClosed(true)} aria-label="Close player"><X size={12} /></button></span></div>
                          <div className="player-frame"><iframe title={openSession.title} src={playerSrc} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /></div>
                          <p className="player-title">{openSession.title}</p>
                        </section>
                      )}
                      {renderHud()}
                    </div>
                  )}
                  <span className="hud-readout bl">{voiceLabel ? `VOICE · ${voiceLabel.replace(/Microsoft | Online \(Natural\)| - English.*$/g, "").toUpperCase().slice(0, 26)}` : "VOICE · DEFAULT"}</span>
                  <span className="hud-readout br">{micOn ? "MIC · LIVE" : "MIC · OFF"}</span>
                </section>
              )}

              {section === "missions" && (
                <section className="glass-panel missions-panel"><PanelTitle eyebrow="OPERATIONS / 02" title="Mission directory" icon={CheckCircle2} accessory={<span className="small-count">{tasks.length} TOTAL</span>} />
                  <form className="task-add" onSubmit={(e) => { e.preventDefault(); addTask(taskTitle, taskDate, taskTrack); setTaskTitle(""); }}>
                    <input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="e.g. Practice Wireshark packet analysis" required aria-label="New mission" />
                    <input type="date" value={taskDate} onChange={(e) => setTaskDate(e.target.value)} aria-label="Mission due date" />
                    <select value={taskTrack} onChange={(e) => setTaskTrack(e.target.value)} aria-label="Learning track"><option>Cybersecurity</option><option>Web development</option><option>Career</option></select>
                    <button type="submit"><Plus size={17} /> Add mission</button>
                  </form>
                  <div className="mission-list">
                    {tasks.length ? tasks.map((task) => <TaskRow key={task.id} task={task} today={today} onToggle={() => toggleTask(task.id)} onDelete={() => setTasks((current) => current.filter((item) => item.id !== task.id))} />) : <p className="empty-message">Your mission directory is empty.</p>}
                  </div>
                </section>
              )}

              {section === "learning" && (
                <section className="glass-panel tracks-panel"><PanelTitle eyebrow="ACADEMY / 01" title="Your areas of focus" icon={Shield} />
                  {[
                    { icon: Shield, name: "Cybersecurity", focus: "SOC fundamentals · Networking · Defensive analysis", count: tasks.filter((task) => task.track === "Cybersecurity" && !task.done).length },
                    { icon: Code2, name: "Web development", focus: "React · UI engineering · Accessibility", count: tasks.filter((task) => task.track === "Web development" && !task.done).length },
                    { icon: Terminal, name: "Career", focus: "Portfolio · Internship prep · Interview practice", count: tasks.filter((task) => task.track === "Career" && !task.done).length },
                  ].map(({ icon: Icon, name, focus, count }) => <div className="learning-card" key={name}><span className="learning-icon"><Icon size={21} /></span><div><strong>{name}</strong><p>{focus}</p></div><span className="learning-count">{count} OPEN</span></div>)}
                  <p className="fine-print">These are personal study tracks. AURORA isn't performing live security monitoring.</p>
                </section>
              )}

              {section === "learn" && (
                <>
                  <section className="glass-panel learn-panel"><PanelTitle eyebrow="STUDY / 01" title="Cybersecurity video path" icon={PlayCircle} accessory={<button className="text-link" onClick={watchNext}>{openSession ? "Resume" : "Watch now"} <ArrowRight size={15} /></button>} />
                    <div className="stat-grid">
                      <div><strong>{stats.total}</strong><span>FINISHED</span></div>
                      <div><strong>{stats.week}</strong><span>LAST 7 DAYS</span></div>
                      <div><strong>{stats.avg || "–"}</strong><span>AVG MINUTES</span></div>
                      <div><strong><Flame size={16} /> {stats.streak}</strong><span>DAY STREAK</span></div>
                    </div>
                    <p className="learn-level">{levelInfo.text}</p>
                    <p className="fine-print tight">{paceNudge(stats)}</p>
                    {openSession && (
                      <div className="session-card"><div><span className="eyebrow">IN PROGRESS · {openSession.level}</span><strong>{openSession.title}</strong><small>Started {new Date(openSession.startedAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</small></div><div className="session-actions"><button onClick={() => openUrl(openSession.url)}><ExternalLink size={14} /> Open</button><button onClick={finishWatch}><Check size={14} /> Mark finished</button></div></div>
                    )}
                  </section>
                  <section className="glass-panel path-panel"><PanelTitle eyebrow="STUDY / 02" title="Your path" icon={BookOpen} />
                    {CURRICULUM.map((level) => {
                      const doneIds = new Set(watch.history.filter((entry) => entry.finishedAt).map((entry) => entry.id));
                      return (
                        <div className="path-level" key={level.id}>
                          <h4>{level.name}</h4>
                          {level.items.map((item) => <div className={`path-item ${doneIds.has(item.id) ? "done" : ""}`} key={item.id}><span className="path-dot">{doneIds.has(item.id) ? <Check size={11} /> : null}</span><span>{item.title}</span></div>)}
                        </div>
                      );
                    })}
                    {recentWatch.length > 0 && <div className="path-level"><h4>Recent sessions</h4>{recentWatch.map((entry) => <div className="path-item" key={`${entry.id}-${entry.startedAt}`}><span className="path-dot">{entry.finishedAt ? <Check size={11} /> : <Clock3 size={11} />}</span><span>{entry.title}<small>{entry.finishedAt ? ` · ${sessionMinutes(entry)} min` : " · in progress"}</small></span></div>)}</div>}
                    <p className="fine-print tight">Some items open YouTube search results for that topic. Pick any result you like and Aurora tracks the session the same way.</p>
                  </section>
                </>
              )}

              {section === "links" && (
                <>
                  <section className="glass-panel links-panel"><PanelTitle eyebrow="LINKS / 01" title="Linked accounts" icon={Link2} />
                    <div className="link-form">
                      <label>GitHub username<input value={links.github} onChange={(e) => setLink("github", e.target.value)} placeholder="username" /></label>
                      <label>Cisco course name<input value={links.ciscoCourse} onChange={(e) => setLink("ciscoCourse", e.target.value)} placeholder="e.g. Introduction to Cybersecurity" /></label>
                      <label>Cisco progress (%)<input type="number" min="0" max="100" value={links.ciscoPercent} onChange={(e) => setLink("ciscoPercent", e.target.value)} placeholder="0-100" /></label>
                      <label>Cisco course or profile URL<input value={links.cisco} onChange={(e) => setLink("cisco", e.target.value)} placeholder="https://..." /></label>
                      <label>LinkedIn profile URL<input value={links.linkedin} onChange={(e) => setLink("linkedin", e.target.value)} placeholder="https://www.linkedin.com/in/..." /></label>
                      <label>Aurora voice<select value={links.voiceName} onChange={(e) => setLink("voiceName", e.target.value)}><option value="">Auto (female voice)</option>{voices.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}</select></label>
                      <label>Task reminders<select value={links.remindMin} onChange={(e) => setLink("remindMin", Number(e.target.value))}><option value={0}>Off</option><option value={15}>Every 15 min</option><option value={30}>Every 30 min</option><option value={60}>Every hour</option></select></label>
                    </div>
                    <div className="link-actions">
                      <button onClick={() => openLink("github")}><GitBranch size={14} /> GitHub</button>
                      <button onClick={() => openLink("cisco")}><ExternalLink size={14} /> Cisco</button>
                      <button onClick={() => openLink("linkedin")}><ExternalLink size={14} /> LinkedIn</button>
                      <button onClick={() => say("Hello, I'm Aurora. This is how I'll sound every time.")}><Volume2 size={14} /> Test voice</button>
                      <button onClick={() => { if ("Notification" in window) Notification.requestPermission(); }}><Bell size={14} /> Enable notifications</button>
                    </div>
                    <p className="fine-print tight">{voiceLabel ? `Voice in use: ${voiceLabel}.` : "No female English voice was found on this device. Install one in Windows Settings, Time & language, Speech, or pick a voice above."} </p>
                    <p className="fine-print tight">GitHub is read live from its public API. Cisco and LinkedIn don't offer a public way to read your progress, so Aurora stores the percent you enter and opens your links. Reminders run while the app is open; notifications also appear while Aurora is asleep once allowed.</p>
                  </section>
                  <section className="glass-panel repo-panel"><PanelTitle eyebrow="LINKS / 02" title="Project insights" icon={GitBranch} accessory={<button className="text-link" onClick={refreshGithub}>Refresh <RefreshCw size={14} /></button>} />
                    {ghStatus && <p className="empty-message">{ghStatus}</p>}
                    {insight ? (
                      <>
                        <p className="insight-headline">{insight.headline}</p>
                        <ul className="insight-tips">{insight.tips.map((tip) => <li key={tip}>{tip}</li>)}</ul>
                        {insight.sorted.slice(0, 8).map((repo) => (
                          <a className="repo-row" key={repo.name} href={repo.url} target="_blank" rel="noreferrer"><div><strong>{repo.name}</strong><small>{repo.description || "No description"}</small></div><span>{repo.language || "–"} · {agoText(daysSince(repo.pushedAt))}</span></a>
                        ))}
                        <p className="fine-print tight">Based on public repository details only, not a review of your code or private repositories.</p>
                      </>
                    ) : !ghStatus && <p className="empty-message">Press Refresh, or say "Give me insight on my projects".</p>}
                  </section>
                </>
              )}

              <div className="command-dock">
                {showLog && (
                  <div className="log-panel"><div className="chat-log" aria-live="polite" ref={logRef}>{messages.slice(-14).map((item, index) => <div className={`chat-message ${item.author}`} key={`${index}-${item.text.slice(0, 12)}`}><span>{item.author === "you" ? "YOU" : "AURORA"}</span><p>{item.text}</p>{item.link && <button type="button" className="chat-link" onClick={() => openUrl(item.link)}><ExternalLink size={13} /> Open link</button>}</div>)}</div></div>
                )}
                {section === "overview" && !hud && (
                  <div className="dock-chips">{["What should I watch now?", "What are my tasks?", "Show my deadlines", "How is my progress?", "Word of the day"].map((text) => <button type="button" key={text} onClick={() => processCommand(text)}>{text}</button>)}</div>
                )}
                <form className="dock-form" onSubmit={(e) => { e.preventDefault(); processCommand(commandText); setCommandText(""); }}>
                  <button type="button" className={`dock-btn ${micOn ? "on" : ""}`} onClick={microphoneToggle} aria-label={micOn ? "Turn microphone off" : "Turn microphone on"} title={micOn ? "Mic on" : "Mic off"}>{micOn ? <Mic size={17} /> : <MicOff size={17} />}</button>
                  <input value={commandText} onChange={(e) => setCommandText(e.target.value)} placeholder="Ask Aurora…" aria-label="AURORA command" />
                  <button type="submit" className="dock-btn send" aria-label="Send command"><Send size={17} /></button>
                  <button type="button" className={`dock-btn ${showLog ? "on" : ""}`} onClick={() => setShowLog((v) => !v)} aria-label="Toggle conversation log" title="Conversation log"><Terminal size={17} /></button>
                  <button type="button" className="dock-btn" onClick={() => { speechIdRef.current += 1; window.speechSynthesis?.cancel(); speakingRef.current = false; setSpeaking(false); setMuted((v) => !v); if (micWantedRef.current) resumeRecognition(); }} aria-label={muted ? "Unmute Aurora" : "Mute Aurora"} title={muted ? "Unmute" : "Mute"}>{muted ? <VolumeX size={17} /> : <Volume2 size={17} />}</button>
                  <button type="button" className="dock-btn" onClick={sleep} aria-label="Put Aurora to sleep" title="Sleep"><Moon size={17} /></button>
                </form>
              </div>
            </main>
          </div>
        </div>
      )}
    </div>
  );
}

function TaskRow({ task, today, onToggle, onDelete }) {
  const dueText = !task.due ? "No date" : task.due < today && !task.done ? `Overdue · ${formattedDate(task.due)}` : task.due === today ? "Due today" : formattedDate(task.due);
  return (
    <div className={`task-row ${task.done ? "completed" : ""}`}>
      <button className="task-check" onClick={onToggle} aria-label={task.done ? `Mark ${task.title} incomplete` : `Complete ${task.title}`}><Check size={15} /></button>
      <div className="task-details"><strong>{task.title}</strong><small>{task.track} <span>·</span> {dueText}</small></div>
      {onDelete && <button className="task-delete" onClick={onDelete} aria-label={`Delete ${task.title}`} title="Delete task"><Trash2 size={16} /></button>}
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
