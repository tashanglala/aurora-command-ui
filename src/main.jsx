import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity, Hand, ArrowRight, AudioLines, Bell, Check, CheckCircle2, ChevronRight,
  CircleHelp, Clock3, Code2, Command, Fingerprint, Headphones, Keyboard,
  LayoutDashboard, LockKeyhole, Mic, MicOff, Minimize2, Moon, Plus, Power, Radar,
  Send, Shield, ShieldCheck, Sparkles, Terminal, Trash2, Volume2, VolumeX,
  X, BookOpen, BrainCircuit, ExternalLink, Flame, GitBranch, Link2, PlayCircle, RefreshCw,
} from "lucide-react";
import {
  CURRICULUM, STORE, levelProgress, load, pickNext,
  paceNudge, paceStats, save, searchYouTube, sessionMinutes, wordOfTheDay, fetchNews,
  askOllama, listOllamaModels, parseNewsFollowup,
} from "./learning.js";
import { GithubConnection, GithubReport, GithubStatusContent } from "./GithubFocus.jsx";
import { githubActivityText, githubUsername, isFineGrainedToken, loadGithubFocus, loadGithubProjects } from "./github.js";
import { importGithubProjects } from "./githubBrain.js";
import "./theme.css";
import "./styles.css";
import "./news.css";
import { startHandTracking } from "./handTrigger.js";
import { createOrbGesture, updateOrbGesture } from "./orbGesture.js";
import "./standby.css";
import HoloOrb from "./HoloOrb.jsx";
import NewsGlobe from "./NewsGlobe.jsx";
import ParticleOrb from "./ParticleOrb.jsx";
import JarvisRings from "./JarvisRings.jsx";
import SecondBrain from "./SecondBrain.jsx";
import ProjectWorkspace from "./ProjectWorkspace.jsx";
import { classifyProjectCommand, useProjectWorkspace } from "./projectWorkspace.js";
import { buildBrainContext, MODEL_KEY, readBrain, saveBrain } from "./brain.js";
import { parseDashboardIntent } from "./dashboardIntents.js";
import { AURORA_PREFIX, AURORA_PREFIX_RAW, focusAdvice, isFocusCommand, isStopCommand } from "./commandFocus.js";
import { routeCompanion, LISTEN_SYSTEM, HELPLINE_MESSAGE, START_MESSAGE, END_MESSAGE } from "./companion.js";

// Keep the storage key from AURORA's original uploaded project so existing tasks survive.
const STORAGE_KEY = "aurora.v2.missions";
const WELCOME_TASKS = [
  { id: 1, title: "Review cybersecurity lab notes", track: "Cybersecurity", due: "", done: false },
  { id: 2, title: "Finish web studio landing page", track: "Web development", due: "", done: false },
  { id: 3, title: "Plan weekly roadmap", track: "Career", due: "", done: true },
];
const PRESETS = ["What should I watch now?", "What are my tasks?", "Show my deadlines", "How is my progress?", "Give me insight on my projects", "What can you do?"];
const isHttp = (url) => /^https?:\/\//i.test(url || "");

function readPublicGithub(profile) {
  const cached = load(STORE.gh, null);
  const user = githubUsername(profile).toLowerCase();
  if (!user || cached?.privateSession !== false || typeof cached.user !== "string" ||
    cached.user.toLowerCase() !== user || !Number.isFinite(cached.fetchedAt) ||
    !Array.isArray(cached.repos) || !Array.isArray(cached.note)) return null;
  return cached;
}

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
    <button type="button" className={`aurora-orb holo ${phase} ${size}`} onClick={onClick}
      aria-label="Toggle AURORA microphone" title="Click to enable or disable microphone">
      <JarvisRings phase={phase} />
      <HoloOrb phase={phase} />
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
const isPersistentHud = (type) => type === "news-detail" || type === "repos";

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

function HudFrame({ title, tag, onClose, persistent, children }) {
  return (
    <section className="hud-card">
      <i className="hud-corner tr" /><i className="hud-corner bl" /><span className="hud-scan" />
      <div className="hud-head"><span>// {title}</span><span className="hud-tag">{tag}<button type="button" onClick={onClose} aria-label="Dismiss"><X size={12} /></button></span></div>
      {children}
      {!persistent && <span className="hud-timer" style={{ animationDuration: `${HUD_MS}ms` }} />}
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


function MiniRing({ value, label, text }) {
  const c = 2 * Math.PI * 26;
  return (
    <div className="mini-ring">
      <svg viewBox="0 0 64 64" role="img" aria-label={`${label} ${text ?? value}`}>
        <circle cx="32" cy="32" r="26" className="g-track" />
        <circle cx="32" cy="32" r="26" className="g-fill" strokeDasharray={`${(Math.min(100, value) / 100) * c} ${c}`} transform="rotate(-90 32 32)" />
        <text x="32" y="37" textAnchor="middle">{text ?? `${value}%`}</text>
      </svg>
      <span>{label}</span>
    </div>
  );
}

function trendPath(values) {
  const max = Math.max(1, ...values);
  return values.map((v, i) => `${i ? "L" : "M"}${(i / 6) * 200},${52 - (v / max) * 46}`).join(" ");
}

function App() {
  const [awake, setAwake] = useState(false);
  const [handOn, setHandOn] = useState(() => load("aurora.v2.hand", false));
  const [gestureStatus, setGestureStatus] = useState("field");
  const [cameraState, setCameraState] = useState("off");
  const [cameraError, setCameraError] = useState("");
  const orbControl = useRef(createOrbGesture());
  const videoRef = useRef(null);
  const orbStageRef = useRef(null);
  const [tasks, setTasks] = useState(readTasks);
  const [section, setSection] = useState("overview");
  const [listening, setListening] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState("Microphone off");
  const [transcript, setTranscript] = useState("");
  const [showWakeInput, setShowWakeInput] = useState(false);
  const [wakeText, setWakeText] = useState("");
  const [commandText, setCommandText] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDate, setTaskDate] = useState(localDay());
  const [taskTrack, setTaskTrack] = useState("Cybersecurity");
  const [clock, setClock] = useState(() => new Date());
  const [watch, setWatch] = useState(() => load(STORE.watch, { history: [] }));
  const [brain, setBrain] = useState(readBrain);
  const brainRef = useRef(brain);
  const [brainGithubOpen, setBrainGithubOpen] = useState(false);
  const [modelChoice, setModelChoice] = useState(() => load(MODEL_KEY, ""));
  const [models, setModels] = useState([]);
  const [modelStatus, setModelStatus] = useState("");
  const workspace = useProjectWorkspace({ active: awake && section === "brain", model: modelChoice, items: brain });
  const projectWorkspaceRef = useRef(null);
  const selectedProject = workspace.selection?.fullName;
  useEffect(() => {
    if (awake && section === "brain" && selectedProject) projectWorkspaceRef.current?.scrollIntoView({ block: "start" });
  }, [awake, section, selectedProject]);
  const [links, setLinks] = useState(() => ({
    github: "tashanglala", voiceName: "", ytKey: "", cisco: "", linkedin: "", ciscoCourse: "", ciscoPercent: "", remindMin: 30,
    ...load(STORE.links, {}),
  }));
  const [gh, setGh] = useState(() => readPublicGithub(links.github));
  const [ghStatus, setGhStatus] = useState("");
  const [ghBusy, setGhBusy] = useState(false);
  const githubTokenRef = useRef("");
  const githubRequestRef = useRef(null);
  const githubImportRequestRef = useRef(null);
  const [githubImport, setGithubImport] = useState({ busy: false, message: "" });
  const [voices, setVoices] = useState([]);
  const [voiceLabel, setVoiceLabel] = useState("");
  const [playerClosed, setPlayerClosed] = useState(true);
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
  const aiHistory = useRef([]);
  const aiRequestRef = useRef(null);
  const [newsIdx, setNewsIdx] = useState(-1);
  const [newsBusy, setNewsBusy] = useState(false);
  const [newsNotice, setNewsNotice] = useState("");
  const newsRequestRef = useRef(null);
  const newsTitleRef = useRef(null);
  const listenHistory = useRef([]);
  const listenRef = useRef(false);
  const [listenOn, setListenOn] = useState(false);
  const aiModel = useRef("");
  const [news, setNews] = useState({ items: [], at: 0, kind: "cyber" });
  const mutedRef = useRef(false);
  const restartTimerRef = useRef(null);
  const commandHandlerRef = useRef(() => {});
  const logsEndRef = useRef(null);
  const remindRef = useRef(() => {});
  const voiceRef = useRef(null);
  const speechIdRef = useRef(0);
  const lastSpokenAtRef = useRef(0);
  const utteranceRef = useRef(null);
  const logRef = useRef(null);
  const watchRequestRef = useRef(null);
  const commandVersionRef = useRef(0);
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
  const last7 = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); });
  const dayOf = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const taskTrend = last7.map((k) => finished.filter((t) => t.doneOn === k).length);
  const studyTrend = last7.map((k) => watch.history.filter((h) => h.finishedAt && dayOf(h.finishedAt) === k).length);
  const studyMax = Math.max(1, ...studyTrend);
  const levelInfo = levelProgress(watch.history);
  const openSession = watch.history.find((entry) => !entry.finishedAt);
  const recentWatch = [...watch.history].reverse().slice(0, 6);
  const playerSrc = openSession && !playerClosed ? embedUrl(openSession.url) : null;
  const hasSide = Boolean(hud || playerSrc || (blockedLink && !playerSrc));
  const planList = [...pending].sort(byDue);
  const githubTaskTitle = gh?.focus && (gh.focus.repo.private ? "Work on my GitHub focus task" : gh.focus.next.taskTitle);
  const githubTaskAdded = pending.some((task) => task.track === "GitHub" && task.title === githubTaskTitle);
  const setLink = (key, value) => setLinks((current) => ({ ...current, [key]: value }));

  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks)); }, [tasks]);
  useEffect(() => { save(STORE.watch, watch); }, [watch]);
  useEffect(() => { save(STORE.links, links); }, [links]);
  useEffect(() => () => {
    githubRequestRef.current?.abort();
    githubImportRequestRef.current?.abort();
  }, []);
  useEffect(() => {
    const minutes = Number(links.remindMin);
    if (!minutes) return undefined;
    const timer = setInterval(() => remindRef.current(), minutes * 60000);
    return () => clearInterval(timer);
  }, [links.remindMin]);
  useEffect(() => {
    let timer;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(update, 60000 - Date.now() % 60000);
    };
    const update = () => {
      setClock(new Date());
      schedule();
    };
    schedule();
    document.addEventListener("visibilitychange", update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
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
    aiRequestRef.current?.abort();
    clearTimeout(restartTimerRef.current);
    recognitionRef.current?.abort();
    newsRequestRef.current?.abort();
    watchRequestRef.current?.abort();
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

  useEffect(() => {
    if (!hud) return;
    clearTimeout(hudTimerRef.current);
    if (isPersistentHud(hud.type)) return;
    if (!speaking) hudTimerRef.current = setTimeout(() => setHud(null), hud.type === "news" ? 20000 : HUD_MS);
  }, [hud, speaking]);

  useEffect(() => {
    if (hud?.type === "news-detail") newsTitleRef.current?.focus();
  }, [hud]);

  function showHud(type, extra = {}) {
    clearTimeout(hudTimerRef.current);
    setHud({ type, key: Date.now(), ...extra });
    if (!isPersistentHud(type)) hudTimerRef.current = setTimeout(() => setHud(null), HUD_MS);
  }

  function closeHud() {
    clearTimeout(hudTimerRef.current);
    setHud(null);
  }

  function showCaption(text, hold = false) {
    clearTimeout(captionTimerRef.current);
    setCaption({ text, key: Date.now() });
    if (!hold) captionTimerRef.current = setTimeout(() => setCaption(null), Math.min(14000, 5000 + text.length * 55));
  }

  function stopSpeechOutput() {
    if (!speakingRef.current) return;
    speechIdRef.current += 1;
    if (window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
    }
    speakingRef.current = false;
    lastSpokenAtRef.current = Date.now();
    setSpeaking(false);
    if (micWantedRef.current) resumeRecognition();
  }

  function stopSpeaking() {
    commandVersionRef.current += 1;
    cancelAi();
    cancelWatchRequest();
    stopSpeechOutput();
    setCaption(null);
    cancelNewsRequest();
    closeHud();
    setPlayerClosed(true);
    setBlockedLink(null);
  }

  function say(text, link, opts = {}) {
    report(text, "aurora", link);
    showCaption(text);
    if (mutedRef.current || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    const id = speechIdRef.current + 1;
    speechIdRef.current = id;
    window.speechSynthesis.cancel();
    speakingRef.current = true;
    setSpeaking(true);
    clearTimeout(restartTimerRef.current);
    const chunks = splitSpeech(text);
    let index = 0;
    let watchdog = null;
    const finish = () => {
      if (speechIdRef.current !== id) return;
      clearTimeout(watchdog);
      speakingRef.current = false;
      lastSpokenAtRef.current = Date.now();
      setSpeaking(false);
      resumeRecognition();
    };
    const next = () => {
      if (speechIdRef.current !== id) return;
      if (index >= chunks.length) { finish(); return; }
      const utterance = new SpeechSynthesisUtterance(chunks[index]);
      index += 1;
      opts.onChunk?.(chunks[index - 1]);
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

  useEffect(() => {
    orbControl.current = { ...createOrbGesture(), burstId: orbControl.current.burstId };
    setGestureStatus("field");
    if (awake || !handOn || !videoRef.current) {
      setCameraState("off");
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    let status = "field";
    setCameraState("starting");
    startHandTracking(videoRef.current, (frame) => {
      if (signal.aborted) return;
      const gesture = orbControl.current;
      updateOrbGesture(gesture, frame, performance.now());
      const next = gesture.mode === "orb" && gesture.armed ? "armed" : gesture.mode;
      if (next !== status) {
        status = next;
        setGestureStatus(next);
      }
    }, { signal }).then(() => {
      if (!signal.aborted) setCameraState("ready");
    }).catch((error) => {
      if (signal.aborted) return;
      setCameraError(error?.message || "Hand tracking could not start.");
      setHandOn(false);
      save("aurora.v2.hand", false);
    });
    return () => controller.abort();
  }, [awake, handOn]);

  function toggleHand() {
    const next = !handOn;
    setCameraError("");
    setHandOn(next);
    save("aurora.v2.hand", next);
  }

  function wake() {
    if (awake) return;
    setAwake(true);
    setPlayerClosed(true);
    setBlockedLink(null);
    closeHud();
    setHud(null);
    lastSpokenAtRef.current = Date.now();
    setShowWakeInput(false);
    const hour = new Date().getHours();
    const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
    say(`${greeting}. AURORA online. You have ${pending.length} unfinished tasks, ${overdue.length} overdue and ${dueToday.length} due today. Word of the day: ${word.word}. ${word.line}`);
  }

  function sleep() {
    if (!awake) return;
    commandVersionRef.current += 1;
    cancelAi();
    cancelWatchRequest();
    setAwake(false);
    setPlayerClosed(true);
    setBlockedLink(null);
    setTranscript("");
    cancelNewsRequest();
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

  function cancelWatchRequest() {
    watchRequestRef.current?.abort();
    watchRequestRef.current = null;
  }

  async function watchNext() {
    if (openSession) {
      setPlayerClosed(false);
      const playable = Boolean(embedUrl(openSession.url));
      const ok = playable ? true : openUrl(openSession.url);
      if (!ok) setBlockedLink({ url: openSession.url, title: openSession.title });
      say(`You're still on ${openSession.title}. ${playable ? "Playing it here." : ok ? "Reopening it." : "Use the link to continue."} Say "I finished the video" when you're done.`, openSession.url);
      return;
    }
    if (watchRequestRef.current) return;
    const hasKey = Boolean(links.ytKey.trim());
    const { level, item, review } = pickNext(watch.history, hasKey);
    let entry = { id: item.id, title: item.title, level: level.name, url: item.url };
    let note = "";
    if (item.kind === "search" && hasKey) {
      const request = new AbortController();
      watchRequestRef.current = request;
      showCaption(`${review ? "Review pick. " : ""}${level.name}. Finding a video on ${item.title}…`);
      try {
        const results = await searchYouTube(item.title, links.ytKey.trim(), request.signal);
        if (request.signal.aborted) return;
        const seen = new Set(watch.history.map((h) => h.videoId).filter(Boolean));
        const fresh = results.filter((r) => !seen.has(r.id));
        const pool = fresh.length ? fresh : results;
        const picked = pool[Math.floor(Math.random() * pool.length)];
        if (picked) entry = { ...entry, title: picked.channel ? `${picked.title} (${picked.channel})` : picked.title, url: `https://www.youtube.com/watch?v=${picked.id}`, videoId: picked.id };
        else note = "I found no embeddable video, so I'm opening the results page. ";
      } catch {
        if (request.signal.aborted) return;
        note = "YouTube search didn't return a video. ";
      } finally {
        if (watchRequestRef.current === request) watchRequestRef.current = null;
      }
    }
    const session = { ...entry, startedAt: Date.now() };
    setWatch((current) => ({ history: [...current.history, session] }));
    setPlayerClosed(false);
    const playable = Boolean(embedUrl(entry.url));
    const ok = playable ? true : openUrl(entry.url);
    if (!ok) setBlockedLink({ url: entry.url, title: entry.title });
    const searchPage = !playable && item.kind === "search";
    const what = searchPage ? `YouTube results for ${item.title}` : entry.title;
    const intro = item.kind === "search" && hasKey ? "" : `${review ? "Review pick. " : ""}${level.name}. `;
    say(`${note}${intro}${playable ? "Playing" : ok ? "Opening" : "Ready:"} ${what}. Say "I finished the video" when you're done so I can track your pace.${ok ? "" : " Your browser blocked the pop-up, so use the link."}`, entry.url);
  }

  function finishWatch() {
    if (!openSession) { say("You don't have a video in progress. Ask me what to watch."); return; }
    const finishedAt = Date.now();
    const history = watch.history.map((entry) => (entry === openSession ? { ...entry, finishedAt } : entry));
    setWatch({ history });
    setBlockedLink(null);
    setPlayerClosed(true);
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

  function clearGithub(status = "") {
    githubRequestRef.current?.abort();
    githubRequestRef.current = null;
    githubTokenRef.current = "";
    setGh(null);
    setGhBusy(false);
    setGhStatus(status);
  }

  function endPrivateGithub() {
    clearGithub("Private GitHub session ended.");
    setGh(readPublicGithub(links.github));
  }

  async function refreshGithub(token = githubTokenRef.current) {
    const username = githubUsername(links.github);
    if (!token && !username) {
      const error = "Enter your GitHub username or profile URL in Projects & links.";
      setGhStatus(error);
      return { error };
    }
    githubRequestRef.current?.abort();
    const controller = new AbortController();
    githubRequestRef.current = controller;
    setGhBusy(true);
    setGhStatus("Loading your GitHub activity and open work…");
    try {
      const data = await loadGithubFocus({ username, token, signal: controller.signal });
      if (githubRequestRef.current !== controller) return null;
      githubTokenRef.current = token;
      if (!token && data.privateSession === false) save(STORE.gh, data);
      setGh(data);
      setGhStatus("");
      return { data };
    } catch (err) {
      if (githubRequestRef.current !== controller) return null;
      const message = err?.message || "Could not reach GitHub.";
      setGhStatus(message);
      return { error: message };
    } finally {
      if (githubRequestRef.current === controller) {
        githubRequestRef.current = null;
        setGhBusy(false);
      }
    }
  }

  function connectPrivateGithub(token) {
    if (!isFineGrainedToken(token)) {
      setGhStatus("Paste a GitHub fine-grained token that starts with github_pat_.");
      return;
    }
    refreshGithub(token);
  }

  function addGithubTask() {
    if (!githubTaskTitle || githubTaskAdded) return;
    addTask(githubTaskTitle, today, "GitHub");
    showCaption("Added the GitHub next step to your planner.");
  }

  function openSecondBrain() {
    setCaption(null);
    closeHud();
    setSection("brain");
  }

  async function projectInsight(intent = "focus", force = false, destination = "overview") {
    const commandVersion = commandVersionRef.current;
    if (destination === "brain") {
      openSecondBrain();
      setBrainGithubOpen(true);
    } else {
      setSection("overview");
      showHud("repos", { intent });
    }
    const snapshot = !force && gh;
    const refreshing = snapshot && Date.now() - snapshot.fetchedAt >= 300000;
    if (refreshing && !githubRequestRef.current) void refreshGithub();
    if (!snapshot) showCaption("Checking GitHub…");
    const result = snapshot ? { data: snapshot } : await refreshGithub();
    if (!result || commandVersion !== commandVersionRef.current) return;
    const { data, error } = result;
    if (!data) { say(error); return; }
    if (data.privateSession) { say("Your private GitHub report is on screen."); return; }
    const prefix = refreshing ? "From your last GitHub check. " : "";
    const activity = githubActivityText(data.activity);
    if (!data.focus) { say(`${prefix}${activity} I found no active, original repositories for this account.`, data.profileUrl); return; }
    const { next, improvement, repo } = data.focus;
    if (intent === "progress") { say(prefix + activity, data.profileUrl); return; }
    if (intent === "improve") { say(`${prefix}${improvement.title}. ${improvement.detail}`, improvement.url); return; }
    say(`${prefix}Next step in ${repo.name}. ${next.title}. ${next.detail}`, next.url);
  }

  function openLink(kind) {
    const user = githubUsername(links.github);
    const url = kind === "github" ? (gh?.profileUrl || (user ? `https://github.com/${user}` : "")) : links[kind];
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

  function cancelAi() {
    if (!aiRequestRef.current) return;
    aiRequestRef.current.abort();
    aiRequestRef.current = null;
    setThinking(false);
    setCaption(null);
  }

  function clearAiContext() {
    cancelAi();
    aiHistory.current = [];
    listenHistory.current = [];
  }

  function updateBrain(items) {
    saveBrain(items);
    brainRef.current = items;
    clearAiContext();
    setBrain(items);
  }

  async function addGithubProjectsToBrain() {
    if (githubImportRequestRef.current) return;
    const username = githubUsername(links.github);
    if (!username) {
      setGithubImport({ busy: false, error: true, message: "Enter your GitHub username in Projects & links first." });
      return;
    }

    const request = new AbortController();
    githubImportRequestRef.current = request;
    setGithubImport({ busy: true, message: `Loading public repositories for @${username}…` });
    try {
      const repos = await loadGithubProjects({ username, signal: request.signal });
      if (request.signal.aborted) return;
      const { items, added, skipped } = importGithubProjects(brainRef.current, repos);
      if (added) updateBrain(items);

      const addedMessage = added ? `Added ${added} GitHub project${added === 1 ? "" : "s"} from @${username}.` : "";
      const skippedMessage = skipped ? `${skipped} GitHub project${skipped === 1 ? " is" : "s are"} already in Second Brain.` : "";
      const message = [addedMessage, skippedMessage].filter(Boolean).join(" ") || `No public repositories found for @${username}.`;
      setGithubImport({ busy: false, message });
    } catch (error) {
      if (!request.signal.aborted) {
        setGithubImport({ busy: false, error: true, message: error.message || "Aurora couldn't import the GitHub projects. Try again." });
      }
    } finally {
      if (githubImportRequestRef.current === request) githubImportRequestRef.current = null;
    }
  }

  function changeModel(model) {
    clearAiContext();
    aiModel.current = "";
    setModelChoice(model);
    setModelStatus("");
    save(MODEL_KEY, model);
  }

  async function refreshModels() {
    setModelStatus("Checking Ollama…");
    try {
      const names = await listOllamaModels();
      setModels(names);
      setModelStatus(modelChoice && !names.includes(modelChoice) ? "The selected model is unavailable. Choose an installed model." : "Choose a model, or keep Automatic.");
    } catch (error) {
      setModels([]);
      setModelStatus(error.message);
    }
  }

  function aiSystem() {
    return `You are Aurora, a calm voice assistant and coach for a student learning cybersecurity and web development. Answer in at most four short spoken sentences. No markdown, no bullet points, no emojis. Use only the user data below; if something is unknown, say so instead of guessing. Give specific, practical suggestions.
USER DATA (${today}):
Open tasks (${pending.length}): ${pending.slice(0, 10).map((t) => `${t.title}${t.due && t.due < today ? " (overdue)" : ""}`).join("; ") || "none"}.
Finished tasks: ${finished.length}. Completion: ${progress} percent.
Study: ${stats.total} videos finished, ${stats.week} in the last 7 days, ${stats.streak}-day streak, average ${stats.avg || 0} minutes. ${levelProgress(watch.history).text}
Aurora features: voice commands, planner, study path and pace, word of the day, GitHub focus, Cisco progress, numbered tech and cyber news, reminders, and a Second Brain library for saved notes and workflows.`;
  }

  async function askAI(question, mode = "coach") {
    cancelAi();
    const controller = new AbortController();
    aiRequestRef.current = controller;
    setThinking(true);
    showCaption(mode === "listen" ? "Listening to you…" : "Thinking…", true);
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120000)]);
    try {
      let model = modelChoice || aiModel.current;
      if (!model) {
        const names = await listOllamaModels(signal);
        if (controller.signal.aborted) return;
        model = names.find((n) => /llama3|qwen|gemma|mistral|phi/i.test(n)) || names[0];
        aiModel.current = model;
      }
      const hist = mode === "listen" ? listenHistory : aiHistory;
      const history = hist.current.slice(-8);
      const context = buildBrainContext(brain, question);
      const system = [mode === "listen" ? LISTEN_SYSTEM : aiSystem(), context].filter(Boolean).join("\n\n");
      let lastPreview = "";
      let previewAt = -Infinity;
      const reply = await askOllama({ model, system, messages: [...history, { role: "user", content: question }],
        requireLocal: Boolean(context), signal,
        onUpdate: (text) => {
          const now = performance.now();
          if (signal.aborted || !text || text === lastPreview || now - previewAt < 150) return;
          lastPreview = text;
          previewAt = now;
          setCaption((current) => ({ text, key: current?.key ?? Date.now() }));
        },
      });
      if (controller.signal.aborted) return;
      hist.current = [...history, { role: "user", content: question }, { role: "assistant", content: reply }];
      say(reply);
    } catch (error) {
      if (controller.signal.aborted) return;
      aiModel.current = "";
      if (error.code === "model-check") {
        say(error.message);
      } else if (mode === "listen") {
        say("I hear you. Take a gentle breath and take it easy, you deserve a rest. (Ollama isn't running yet—launch Ollama on your PC to enable full AI responses.)");
      } else {
        say(error.code === "no-ollama" ? "My AI brain isn't running. Launch the Ollama app on your computer, keep it open, and ask me again."
          : error.code === "no-model" ? "Ollama is running but has no model installed. Open a terminal and run 'ollama run llama3.2'."
          : "I couldn't get an answer from the AI. Check the Ollama model in Second Brain and try again.");
      }
    } finally {
      if (aiRequestRef.current === controller) {
        aiRequestRef.current = null;
        setThinking(false);
      }
    }
  }

  function cancelNewsRequest() {
    newsRequestRef.current?.abort();
    newsRequestRef.current = null;
    setNewsBusy(false);
  }

  async function readNews(kind) {
    newsRequestRef.current?.abort();
    const request = new AbortController();
    newsRequestRef.current = request;
    report("Fetching the latest headlines…");
    setSection("overview");
    setNewsIdx(-1);
    setNewsBusy(true);
    setNewsNotice("");
    showHud("news");
    try {
      const items = await fetchNews(kind, request.signal);
      if (request.signal.aborted) return;
      setNewsNotice("");
      setNews({ items, at: Date.now(), kind });
      const headlines = items.map((item, i) => `Number ${i + 1}: ${item.title}, from ${item.source}.`).join(" ");
      say(`Here are the latest ${kind === "tech" ? "tech" : "cybersecurity"} headlines. ${headlines} Ask for more details about a story by number.`, undefined, {
        onChunk: (chunk) => {
          const numbers = [...chunk.matchAll(/(?:^|\. )Number (\d+):/g)];
          if (numbers.length) setNewsIdx(Number(numbers.at(-1)[1]) - 1);
        },
      });
    } catch {
      if (request.signal.aborted) return;
      closeHud();
      say("I couldn't reach the news sources. Check your internet connection and try again.");
    } finally {
      if (newsRequestRef.current === request) {
        newsRequestRef.current = null;
        setNewsBusy(false);
      }
    }
  }

  function showNewsStory({ number, open }) {
    setSection("overview");
    if (!news.items.length) {
      const message = newsBusy ? "The headlines are still loading. Ask for a story by number when they appear." : "Ask for the latest news first, then pick a headline by number.";
      setNewsNotice(message);
      say(message);
      return;
    }
    const item = news.items[number - 1];
    if (!item) {
      const message = news.items.length === 1 ? "There's one headline in this briefing. Ask for news number one." : `Choose a headline from 1 to ${news.items.length}.`;
      setNewsNotice(message);
      say(message);
      return;
    }

    cancelNewsRequest();
    setNewsNotice("");
    setNewsIdx(number - 1);
    showHud("news-detail", { item, number });
    if (open) {
      say(openUrl(item.link) ? `Opening headline ${number}.` : "Use the article link on screen to open the story.", item.link);
      return;
    }
    const title = /[.!?]$/.test(item.title) ? item.title : `${item.title}.`;
    const summary = item.details ? item.summary || item.details : "The feed only provided the headline. Open the story to read more.";
    say(`Number ${number}. ${title} From ${item.source}. ${summary}`, item.link);
  }

  function processCommand(input, source = "typed") {
    const raw = input.trim();
    if (!raw) return;
    const normalized = normalize(raw);
    const q = normalized.replace(AURORA_PREFIX, "");
    setTranscript("");

    if (!awake) {
      if (isWakeCommand(normalized)) {
        if (handOn && !orbControl.current.armed && source === "voice") setVoiceMessage("Show your open hand to the camera first.");
        else { report(raw, "you"); wake(); }
      } else if (speakingRef.current && isStopCommand(q)) {
        stopSpeaking();
      } else if (source !== "voice") { report(raw, "you"); report("Standby: waiting for “Aurora, I’m here, wake up”."); }
      return;
    }
    if (source === "voice" && !q) { setVoiceMessage("Listening for your command"); return; }
    report(raw, "you");
    const followup = parseNewsFollowup(q);
    const watchCommand = /\b(what should i watch|what to watch|watch something|recommend a video|video to watch|something to watch)\b/.test(q);
    function beginCommand({ keepWatch = false, keepNews = false } = {}) {
      cancelAi();
      if (!keepWatch) cancelWatchRequest();
      if (!keepNews && newsRequestRef.current) {
        cancelNewsRequest();
        if (hud?.type === "news") closeHud();
      }
      stopSpeechOutput();
      if ((hud?.type === "news-detail" && !followup) || hud?.type === "repos") closeHud();
      return ++commandVersionRef.current;
    }
    const stopListen = () => { listenRef.current = false; setListenOn(false); listenHistory.current = []; };
    if (isStopCommand(q)) {
      stopSpeaking();
      if (listenRef.current && /\bstop (listening|companion|rant)\b/.test(q)) {
        stopListen();
        say(END_MESSAGE);
        return;
      }
      report("Playback stopped.");
      return;
    }
    const route = routeCompanion(q, listenRef.current);
    if (route === "crisis") { beginCommand(); stopListen(); say(HELPLINE_MESSAGE); return; }
    if (isSleepCommand(normalized)) { stopListen(); sleep(); return; }
    if (route === "start") { beginCommand(); listenRef.current = true; setListenOn(true); listenHistory.current = []; say(START_MESSAGE); return; }
    if (route === "end") { beginCommand(); stopListen(); say(END_MESSAGE); return; }
    const dashboard = parseDashboardIntent(q);
    if (dashboard) {
      beginCommand();
      if (dashboard.github) projectInsight("progress", false, dashboard.brain || section === "brain" ? "brain" : "overview");
      else openSecondBrain();
      return;
    }
    const projectCommand = section === "brain" && workspace.selection && classifyProjectCommand(q);
    if (projectCommand) {
      const commandVersion = beginCommand();
      workspace.props.onQueue({ ...projectCommand, question: raw })
        .then(() => {
          if (commandVersion === commandVersionRef.current) say("Queued in the selected project workspace.");
        })
        .catch((error) => {
          if (commandVersion === commandVersionRef.current) say(error.message);
        });
      return;
    }
    if (/\b(?:use (?:my |the )?second brain|(?:ask|recall) (?:from )?(?:my |the )?second brain|what do you remember about)\b/.test(q)) {
      beginCommand();
      askAI(raw, listenRef.current ? "listen" : "coach");
      return;
    }
    if (followup) { beginCommand({ keepNews: true }); showNewsStory(followup); return; }
    if (isFocusCommand(q)) {
      beginCommand();
      if (section !== "overview") setSection("overview");
      const advice = focusAdvice({ nextTask: planList[0], today, github: gh, openSession, learningLevel: levelInfo.current });
      if (advice.showTasks) showHud("tasks");
      say(advice.text, advice.link);
      return;
    }
    if (route === "chat") { beginCommand(); askAI(raw, "listen"); return; }
    if (isWakeCommand(normalized)) { beginCommand(); say("Already online. What would you like to do?"); return; }

    if (/^(?:im |i am |i have |ive |i )?(?:finished|done|completed) (?:watching|the video|with the video|this video)/.test(q)) { beginCommand(); finishWatch(); return; }
    const add = q.match(/^(?:add|create) (?:a )?(?:task|mission|to do|todo)(?: to| called| named)? (.+)$/);
    if (add) {
      beginCommand();
      const rawAdd = raw.replace(AURORA_PREFIX_RAW, "").match(/^(?:add|create) (?:a )?(?:task|mission|to ?do)(?: to| called| named)? (.+)$/i);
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
      beginCommand();
      const target = pending.find((task) => normalize(task.title).includes(complete[1]));
      if (target) { toggleTask(target.id); showHud("tasks"); say(`Mission complete: ${target.title}.`); }
      else say("I couldn't find a matching open task.");
      return;
    }
    if (/\b(news|headlines?|whats happening|what is happening|latest in (?:tech|cyber))\b/.test(q)) { beginCommand({ keepNews: true }); readNews(/\btech(nology)?\b/.test(q) && !/(cyber|secur|hack)/.test(q) ? "tech" : "cyber"); return; }
    if (watchCommand) { beginCommand({ keepWatch: true }); watchNext(); return; }
    if (/\b(my pace|pace report|how fast am i|watch progress|learning pace)\b/.test(q)) { beginCommand(); paceReport(); return; }
    if (/\b(word of the day|motivate me|motivation)\b/.test(q)) { beginCommand(); showHud("word"); say(`Word of the day: ${word.word}. ${word.meaning} ${word.line}`); return; }
    if (/\b(remind me|what did i miss|unfinished|havent finished|not done yet)\b/.test(q)) { beginCommand(); remindNow(); return; }
    const open = q.match(/^open (github|linkedin|cisco)\b/);
    if (open) { beginCommand(); openLink(open[1]); return; }
    if (/\b(cisco)\b/.test(q)) { beginCommand(); ciscoReport(); return; }
    if (/\b(?:connect|link|set up) (?:my )?github\b/.test(q)) {
      beginCommand();
      setSection("links");
      say("Open the GitHub section in Projects and links to connect your account.");
      return;
    }
    if (/\b(insights?|my projects?|my repos|my repositories|github)\b/.test(q)) {
      beginCommand();
      const intent = /\b(improv\w*|better)\b/.test(q) ? "improve" : /\b(progress|activity)\b/.test(q) ? "progress" : "focus";
      projectInsight(intent, /\b(refresh|sync)\b/.test(q));
      return;
    }

    if (/\b(improve|improvement|suggest|suggestion|advice|advise|recommend|what (?:should|can) i (?:add|change|do next|work on|focus)|what to (?:add|improve|do next)|how (?:can|do) i (?:get better|improve)|ask (?:the )?ai|my system|my setup)\b/.test(q)) { beginCommand(); askAI(raw.replace(AURORA_PREFIX_RAW, "")); return; }
    if (/\b(deadlines?|due|overdue)\b/.test(q)) {
      beginCommand();
      showHud("deadlines");
      const dueList = [...overdue, ...dueToday];
      say(dueList.length ? `You have ${dueList.length} urgent deadlines: ${dueList.map((task) => task.title).join(", ")}.` : "No tasks are overdue or due today.");
      return;
    }
    if (/\b(progress|how am i doing|status report)\b/.test(q)) {
      beginCommand();
      showHud("progress");
      say(`Your task completion rate is ${progress} percent. ${finished.length} completed and ${pending.length} remaining.${stats.total ? ` You have finished ${stats.total} study videos.` : ""}${links.ciscoCourse ? ` Cisco ${links.ciscoCourse}: ${links.ciscoPercent || 0} percent.` : ""}`);
      return;
    }
    if (/\b(accomplish|finished today|completed today)\b/.test(q)) {
      beginCommand();
      showHud("tasks", { mode: "done" });
      say(finishedToday.length ? `Today you finished: ${finishedToday.map((task) => task.title).join(", ")}.` : "No tasks have been marked completed today yet.");
      return;
    }
    if (/\b(time|date|day is it)\b/.test(q)) {
      beginCommand();
      showHud("clock");
      say(`It's ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}, ${todayLabel}.`);
      return;
    }
    if (/\b(help|what can you do)\b/.test(q)) {
      beginCommand();
      showHud("help");
      say("I can brief you on numbered news stories, help you plan your GitHub work, and use saved notes and workflows in AI replies. I can also track tasks, deadlines, and study progress. Try: What is the latest news? Or: Show my Second Brain.");
      return;
    }
    if (/\b(my tasks?|open tasks?|show (?:my )?tasks?|what are my tasks?|list tasks?|check tasks?|view tasks?|task list|missions? list|show schedule|what (?:tasks )?do i have(?: to do| today)?)\b/i.test(q)) {
      beginCommand();
      showHud("tasks");
      say(pending.length ? `You have ${pending.length} open tasks: ${pending.slice(0, 6).map((task) => task.title).join(", ")}.` : "All tracked tasks are complete. Excellent work.");
      return;
    }
    if (source === "voice") {
      setMessages((items) => (items[items.length - 1]?.text === raw ? items.slice(0, -1) : items));
      setVoiceMessage(`Heard “${raw}”, but it wasn't a command. Say “help” for options.`);
      return;
    }
    beginCommand();
    askAI(raw);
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
      netFails = 0;
      for (let index = event.resultIndex; index < event.results.length; index++) {
        const result = event.results[index];
        const text = result[0]?.transcript?.trim() || "";
        const normalized = normalize(text);
        const echoWindow = speakingRef.current || Date.now() - lastSpokenAtRef.current < 700;
        if (echoWindow) {
          const explicitCommand = AURORA_PREFIX.test(normalized) && !isWakeCommand(normalized);
          if (!result.isFinal || !(explicitCommand || isStopCommand(normalized))) continue;
        }
        if (result.isFinal && text) {
          commandHandlerRef.current(text, "voice");
          return;
        }
        if (text) setTranscript(text);
      }
    };
    let netFails = 0;
    recognizer.onerror = (event) => {
      const inElectron = /electron/i.test(navigator.userAgent);
      if (event.error === "network" && !inElectron && netFails < 2) { netFails += 1; return; }
      if (["not-allowed", "service-not-allowed", "audio-capture", "network"].includes(event.error)) {
        const errors = {
          "not-allowed": "Microphone blocked. Allow access in Edge/Chrome and try again.",
          "service-not-allowed": "Browser speech recognition service is unavailable.",
          "audio-capture": "No microphone detected. Check Windows microphone settings.",
          network: inElectron ? "Voice recognition does not work inside the Electron window. Open http://127.0.0.1:5173 in Edge or Chrome for voice, or type your commands." : "Browser speech recognition could not reach its service. Check your internet connection. Text commands still work.",
        };
        micWantedRef.current = false;
        setMicOn(false);
        recognitionRef.current = null;
        setListening(false);
        setTranscript("");
        setVoiceMessage(errors[event.error]);
        report(errors[event.error]);
      }
    };
    recognizer.onend = () => {
      if (recognitionRef.current !== recognizer) return;
      setListening(false);
      if (micWantedRef.current) resumeRecognition();
    };
    try { recognizer.start(); }
    catch { disableMicrophone(); setVoiceMessage("Unable to start the microphone. Try again or type a command."); }
  }

  const microphoneToggle = () => {
    if (micWantedRef.current) disableMicrophone();
    else enableMicrophone();
  };
  const orbPhase = speaking ? "speaking" : thinking ? "speaking" : listening ? "listening" : awake ? "awake" : "sleep";
  const gestureHint = cameraError || (cameraState === "starting" ? "Starting the camera…"
    : cameraState === "ready" ? ({
      field: "Waiting for an open palm",
      orb: "Palm detected · hold to arm voice wake",
      armed: "Palm detected · voice wake armed",
      pinched: "Particles scattered",
    })[gestureStatus] : "Hand trigger off");
  const githubStatusProps = {
    github: gh, status: ghStatus, busy: ghBusy, onAdd: addGithubTask, added: githubTaskAdded,
    onRefresh: githubUsername(links.github) || gh?.privateSession ? () => refreshGithub() : undefined,
    onSettings: () => { closeHud(); setSection("links"); },
  };

  const renderHud = () => {
    if (!hud) return null;
    const frame = (title, tag, body) => <HudFrame key={hud.key} title={title} tag={tag} persistent={isPersistentHud(hud.type)} onClose={() => { stopSpeaking(); closeHud(); }}>{body}</HudFrame>;
    if (hud.type === "news-detail") {
      const { item, number } = hud;
      const date = item.time ? new Date(item.time) : null;
      const hasDate = date && Number.isFinite(date.getTime());
      return frame("Headline details", `Headline ${number}`, (
        <article className="news-story">
          <h2 ref={newsTitleRef} tabIndex={-1}>{item.title}</h2>
          <p className="news-story-meta">{item.source}{hasDate && <> · <time dateTime={date.toISOString()}>{date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}</time></>}</p>
          <p className="news-story-excerpt">{item.details || "The feed only provided the headline. Open the story to read more."}</p>
          <div className="news-story-actions">
            <a href={item.link} target="_blank" rel="noopener noreferrer">Open original story <ExternalLink size={15} /></a>
            <button type="button" onClick={() => { setNewsNotice(""); showHud("news", { restoreFocus: true }); }}>Back to headlines</button>
          </div>
          {newsNotice && <p className="news-story-meta" role="status">{newsNotice}</p>}
        </article>
      ));
    }
    if (hud.type === "news") return frame("Tech & cyber news", newsBusy ? "Loading" : "Headlines", (
      <div className="news-focus">
        <div className="news-globe"><NewsGlobe active={newsIdx} busy={newsBusy} /></div>
        <div className="news-briefing">
          <ol className="news-list">
            {newsBusy ? <li className="news-wait"><span role="status">Loading headlines…</span></li> : news.items.map((n, i) => (
              <li key={n.link} className={i === newsIdx ? "on" : ""}>
                <button type="button" className="news-story-button" autoFocus={hud.restoreFocus && i === newsIdx} onClick={() => processCommand(`Give me more details about news number ${i + 1}`)}>
                  <b>{i + 1}</b><span><strong>{n.title}</strong><small>{n.source}{n.ago ? ` · ${n.ago}` : ""}</small></span>
                </button>
              </li>
            ))}
          </ol>
          {newsNotice && <p className="news-story-meta" role="status">{newsNotice}</p>}
        </div>
      </div>
    ));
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
        const isStatus = hud.intent === "progress";
        return frame(isStatus ? "GitHub status" : "GitHub focus", gh ? `@${gh.user}` : ghBusy ? "Loading" : "GitHub",
          <div className="hud-body">
            <GithubStatusContent {...githubStatusProps} activityFirst={isStatus} />
          </div>);
      }
      case "clock":
        return frame("TIME", todayLabel.toUpperCase(),
          <div className="hud-body hud-clock">{clock.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>);
      case "help":
        return frame("COMMANDS", "SAY OR TYPE",
          <div className="hud-body hud-help">{["What is the latest news?", "Give me more details about the news number 1", "Open the Second Brain and my GitHub status", "Show my Second Brain", "What should I do next on GitHub?", "How is my GitHub progress?", "What should I watch now?", "What are my tasks?", "Show my deadlines", "How is my progress?", "Word of the day", "I finished the video", "Add task study Wireshark due tomorrow"].map((text) => <button type="button" key={text} onClick={() => processCommand(text)}>{text}</button>)}</div>);
      default:
        return null;
    }
  };

  return (
    <div className={`aurora-app ${awake ? "is-awake" : "is-asleep"}`}>
      <div className="global-noise" aria-hidden="true" />
      <div className="starfield" aria-hidden="true" />
      {!awake ? (
        <main className="standby" data-gesture={gestureStatus}>
          <ParticleOrb phase={orbPhase} control={orbControl} focusRef={orbStageRef} gesture={gestureStatus} />
          <header className="standby-header">
            <span className="standby-brand"><Radar size={22} aria-hidden="true" /> Personal command center</span>
            <span className="standby-state"><i aria-hidden="true" /> Standby</span>
          </header>
          <div className="standby-stage">
            <div className="standby-projection" aria-hidden="true" />
            <div ref={orbStageRef} className="standby-focus" aria-hidden="true" />
            <div className="standby-stage-markers" aria-hidden="true" />
            <div className="standby-preview" data-ready={handOn && cameraState === "ready"} aria-hidden="true">
              <video ref={videoRef} muted playsInline />
              <span>Hand camera</span>
            </div>
            <p className="standby-gesture" role="status" data-camera={cameraState} data-error={Boolean(cameraError)}><i aria-hidden="true" />{gestureHint}</p>
          </div>
          <section className="standby-console" aria-labelledby="standby-title">
            <h1 id="standby-title">AURORA<span>.</span></h1>
            <p className="standby-phrase"><span>Wake phrase</span><strong>“Aurora, I’m here, wake up”</strong></p>
            <dl className="standby-guide" aria-label="Hand gestures">
              <div data-current={gestureStatus === "orb" || gestureStatus === "armed"}>
                <Hand size={18} aria-hidden="true" />
                <dt>Open palm</dt>
                <dd>Form the orb</dd>
              </div>
              <div data-current={gestureStatus === "pinched"}>
                <Minimize2 size={18} aria-hidden="true" />
                <dt>Pinch</dt>
                <dd>Scatter the particles</dd>
              </div>
            </dl>
          </section>
          <footer className="standby-footer">
            <div className="standby-controls">
              <button type="button" className="standby-button" data-primary={!handOn} data-active={handOn} onClick={toggleHand}>
                <Hand size={18} aria-hidden="true" /> {handOn ? "Disable hand trigger" : "Enable hand trigger"}
              </button>
              <button type="button" className="standby-button" data-primary={handOn && !micOn} data-active={micOn} onClick={microphoneToggle}>
                {micOn ? <Mic size={18} aria-hidden="true" /> : <MicOff size={18} aria-hidden="true" />}
                {micOn ? "Disable microphone" : "Enable microphone"}
              </button>
              <button type="button" className="standby-button" aria-expanded={showWakeInput} onClick={() => setShowWakeInput((open) => !open)}>
                <Keyboard size={18} aria-hidden="true" /> Type wake phrase
              </button>
            </div>
            {showWakeInput && (
              <form className="standby-entry" onSubmit={(e) => { e.preventDefault(); processCommand(wakeText); setWakeText(""); }}>
                <input value={wakeText} onChange={(e) => setWakeText(e.target.value)} placeholder="Aurora, I'm here, wake up" aria-label="Wake phrase" autoFocus />
                <button type="submit" aria-label="Submit wake command"><ArrowRight size={19} /></button>
              </form>
            )}
            <p role="status" className="standby-voice" data-live={listening}><i aria-hidden="true" />{speaking ? "Aurora is speaking" : transcript ? `Hearing: ${transcript}` : voiceMessage}</p>
            <p className="standby-privacy"><LockKeyhole size={13} aria-hidden="true" /> Local hand tracking</p>
          </footer>
        </main>
      ) : (
        <div className={`workspace${section === "brain" ? " workspace--brain" : ""}`}>
          <header className="workspace-topbar">
            <div className="workspace-brand"><span className="brand-square"><Fingerprint size={19} /></span><span className="brand-name">AURORA<span>.</span></span><span className="brand-divider" /><span className="work-label">PERSONAL COMMAND CENTER</span></div>
            <div className="workspace-top-right"><span className="online-pill"><span className="status-dot" /> ASSISTANT ONLINE</span><span className="date-chip">{clock.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}<small>{todayLabel}</small></span><button className="icon-square sleep-button" aria-label="Put Aurora to sleep" title="Sleep Aurora" onClick={sleep}><Moon size={18} /></button></div>
          </header>

          <div className="hud-columns jv-grid">
            <aside className="plan-sidebar">
              <nav className="side-nav-row" aria-label="Workspace navigation">
                {[
                  { id: "overview", label: "Overview", icon: LayoutDashboard },
                  { id: "missions", label: "My missions", icon: CheckCircle2 },
                  { id: "learning", label: "Learning tracks", icon: Shield },
                  { id: "learn", label: "Study & pace", icon: PlayCircle },
                  { id: "links", label: "Projects & links", icon: GitBranch },
                  { id: "brain", label: "Second Brain", icon: BrainCircuit },
                ].map(({ id, label, icon: Icon }) => (
                  <button key={id} type="button" className={`nav-icon ${section === id ? "selected" : ""}`} onClick={() => id === "brain" ? openSecondBrain() : setSection(id)} title={label} aria-label={label} aria-current={section === id ? "page" : undefined}><Icon size={18} /></button>
                ))}
              </nav>
              {section !== "brain" && <>
              <p className="nav-current">{{ overview: "OVERVIEW", missions: "MY MISSIONS", learning: "LEARNING TRACKS", learn: "STUDY & PACE", links: "PROJECTS & LINKS" }[section] || "OVERVIEW"}</p>
              <section className="jv-panel">
                <div className="jv-head">SYSTEM<span>{listening ? "MIC LIVE" : "MIC OFF"}</span></div>
                <div className="mini-rings"><MiniRing value={progress} label="MISSIONS" /><MiniRing value={Math.min(100, stats.week * 20)} label="THIS WEEK" text={String(stats.week)} /><MiniRing value={Math.min(100, stats.streak * 14)} label="STREAK" text={`${stats.streak}D`} /></div>
              </section>
              <section className="jv-panel">
                <div className="jv-head">AI NEURAL<span>{listenOn ? "RANT MODE" : speaking ? "RESPONDING" : listening ? "LISTENING" : "STANDBY"}</span></div>
                <div className={`wave ${speaking ? "speaking" : listening ? "listening" : ""}`} aria-hidden="true">{Array.from({ length: 34 }, (_, i) => <u key={i} style={{ "--i": i }} />)}</div>
              </section>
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
              <section className="jv-panel">
                <div className="jv-head">MISSIONS · 7 DAYS<span>{taskTrend.reduce((a, b) => a + b, 0)} DONE</span></div>
                <svg viewBox="0 0 200 56" className="trend" role="img" aria-label="Missions finished per day, last 7 days" preserveAspectRatio="none"><path d={`${trendPath(taskTrend)} L200,56 L0,56 Z`} className="t-fill" /><path d={trendPath(taskTrend)} className="t-line" /></svg>
              </section>
              <section className="jv-panel">
                <div className="jv-head">STUDY · 7 DAYS<span>{studyTrend.reduce((a, b) => a + b, 0)} VIDEOS</span></div>
                <div className="jv-bars wide" aria-hidden="true">{studyTrend.map((v, k) => <u key={k} style={{ height: `${8 + (v / studyMax) * 92}%` }} />)}</div>
              </section>
              </>}
            </aside>

            <main className="main-column">
              {section !== "overview" && section !== "brain" && (<div className="page-title"><div><div className="page-kicker">AURORA / {section.toUpperCase()}</div><h1>{({ missions: "Mission planner", learning: "Learning tracks", learn: "Study & pace", links: "Projects & links" })[section] || "Intelligence overview"}</h1><p>Stay focused. Build skills. Track what matters.</p></div><span className="page-label"><Activity size={15} /> PERSONAL OPERATIONS</span></div>)}
              {section === "overview" && (
                <section className={`hud-stage ${hasSide ? "has-card" : ""}`}>
                  {!hasSide ? (
                    <div className="hud-core">
                      <div className="hud-orb-wrap">
                        <span className="hud-ticks" /><span className="hud-ring r1" /><span className="hud-ring r2" />
                        <AuroraOrb phase={orbPhase} size="large" onClick={speaking ? stopSpeaking : microphoneToggle} />
                      </div>
                      <div className="hud-state">{speaking ? "RESPONDING" : thinking ? "THINKING" : listening ? "LISTENING" : "STANDING BY"}</div>
                      <p className="hud-heard">{transcript ? `“${transcript}”` : "\u00a0"}</p>
                      {caption && <p className="hud-caption" key={caption.key}>{caption.text}</p>}
                    </div>
                  ) : (
                    <div className="hud-side full-feature">
                      {blockedLink && !playerSrc && (
                        <section className="hud-card hud-alert"><i className="hud-corner tr" /><i className="hud-corner bl" />
                          <div className="hud-head"><span>// POP-UP BLOCKED</span></div>
                          <p className="hud-note">Allow pop-ups for this site once and Aurora will open YouTube herself next time.</p>
                          <button type="button" className="hud-action" onClick={() => { openUrl(blockedLink.url); setBlockedLink(null); }}><ExternalLink size={13} /> Open {blockedLink.title}</button>
                        </section>
                      )}
                      {playerSrc && (
                        <section className="hud-card hud-player"><i className="hud-corner tr" /><i className="hud-corner bl" />
                          <div className="hud-head"><span>// NOW PLAYING · {openSession.level.toUpperCase()}</span><span className="hud-tag"><button type="button" onClick={() => openUrl(openSession.url)} aria-label="Open on YouTube"><ExternalLink size={12} /></button><button type="button" onClick={finishWatch} aria-label="Mark finished"><Check size={12} /></button><button type="button" onClick={() => { stopSpeaking(); setPlayerClosed(true); }} aria-label="Close player"><X size={12} /></button></span></div>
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
                  <section className="glass-panel github-focus">
                    <PanelTitle title="GitHub focus" icon={GitBranch} accessory={gh?.privateSession && <button type="button" className="text-link" onClick={() => refreshGithub()} disabled={ghBusy}>Refresh <RefreshCw size={14} /></button>} />
                    <GithubConnection
                      username={links.github}
                      onUsername={(value) => { clearGithub(); setLink("github", value); }}
                      onRefresh={() => refreshGithub()}
                      onPrivate={connectPrivateGithub}
                      onDisconnect={endPrivateGithub}
                      github={gh}
                      busy={ghBusy}
                    />
                    <p className="github-status" role="status">{ghStatus}</p>
                    {gh && <GithubReport github={gh} onAdd={addGithubTask} added={githubTaskAdded} />}
                  </section>
                  <section className="glass-panel links-panel"><PanelTitle title="Linked accounts" icon={Link2} />
                    <div className="link-form">
                      <label>Cisco course name<input value={links.ciscoCourse} onChange={(e) => setLink("ciscoCourse", e.target.value)} placeholder="e.g. Introduction to Cybersecurity" /></label>
                      <label>Cisco progress (%)<input type="number" min="0" max="100" value={links.ciscoPercent} onChange={(e) => setLink("ciscoPercent", e.target.value)} placeholder="0-100" /></label>
                      <label>Cisco course or profile URL<input value={links.cisco} onChange={(e) => setLink("cisco", e.target.value)} placeholder="https://www.netacad.com/dashboard" /></label>
                      <label>LinkedIn profile URL<input value={links.linkedin} onChange={(e) => setLink("linkedin", e.target.value)} placeholder="https://www.linkedin.com/in/natasharemoto/?isSelfProfile=true" /></label>
                      <label>Aurora voice<select value={links.voiceName} onChange={(e) => setLink("voiceName", e.target.value)}><option value="">Auto (female voice)</option>{voices.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}</select></label>
                      <label className="wide">YouTube API key (optional, lets Aurora play any topic video herself)<input type="password" autoComplete="off" value={links.ytKey} onChange={(e) => setLink("ytKey", e.target.value)} placeholder="Paste your YouTube Data API key" /></label>
                      <label>Task reminders<select value={links.remindMin} onChange={(e) => setLink("remindMin", Number(e.target.value))}><option value={0}>Off</option><option value={15}>Every 15 min</option><option value={30}>Every 30 min</option><option value={60}>Every hour</option></select></label>
                    </div>
                    <div className="link-actions">
                      <button onClick={() => openLink("github")}><GitBranch size={14} /> GitHub</button>
                      <button onClick={() => openLink("https://www.netacad.com/dashboard")}><ExternalLink size={14} /> Cisco</button>
                      <button onClick={() => openLink("linkedin")}><ExternalLink size={14} /> LinkedIn</button>
                      <button onClick={() => say("Hello, I'm Aurora. This is how I'll sound every time.")}><Volume2 size={14} /> Test voice</button>
                      <button onClick={() => { if ("Notification" in window) Notification.requestPermission(); }}><Bell size={14} /> Enable notifications</button>
                    </div>
                    <p className="fine-print tight">{voiceLabel ? `Voice in use: ${voiceLabel}.` : "No female English voice was found on this device. Install one in Windows Settings, Time & language, Speech, or pick a voice above."} </p>
                    <p className="fine-print tight">Aurora stores the Cisco progress you enter and opens your Cisco and LinkedIn links. Reminders run while the app is open and after notifications are enabled.</p>
                  </section>
                </>
              )}

              {section === "brain" && <SecondBrain items={brain} onChange={updateBrain} model={modelChoice} models={models} modelStatus={modelStatus}
                refreshModels={refreshModels} changeModel={changeModel} githubImport={githubImport} onImportGithub={addGithubProjectsToBrain}
                projectGraph={workspace.graph} onSelectProject={(note) => note ? workspace.select(note) : workspace.close()}
                githubPanel={<details className="brain-github" open={brainGithubOpen} onToggle={(event) => {
                  const open = event.currentTarget.open;
                  if (open === brainGithubOpen) return;
                  if (open) projectInsight("progress", false, "brain");
                  else setBrainGithubOpen(false);
                }}>
                  <summary><GitBranch size={16} aria-hidden="true" /> GitHub status</summary>
                  {brainGithubOpen && <div className="brain-github-report"><GithubStatusContent {...githubStatusProps} /></div>}
                </details>} />}

              {section === "brain" && workspace.selection && (
                <div ref={projectWorkspaceRef} className="project-workspace-slot">
                  <ProjectWorkspace {...workspace.props} />
                </div>
              )}

              <div className="command-dock">
                {(section !== "overview" || hasSide) && !showLog && caption && <p className="dock-caption" role="status">{caption.text}</p>}
                {showLog && (
                  <div className="log-panel"><div className="chat-log" aria-live="polite" ref={logRef}>{messages.slice(-14).map((item, index) => <div className={`chat-message ${item.author}`} key={`${index}-${item.text.slice(0, 12)}`}><span>{item.author === "you" ? "YOU" : "AURORA"}</span><p>{item.text}</p>{item.link && <button type="button" className="chat-link" onClick={() => openUrl(item.link)}><ExternalLink size={13} /> Open link</button>}</div>)}</div></div>
                )}
                {section === "overview" && (
                  <div className="dock-chips">
                    <button type="button" className="dashboard-shortcut" onClick={() => processCommand("Open the Second Brain")}>Second Brain</button>
                    <button type="button" className="dashboard-shortcut" onClick={() => processCommand("GitHub status")}>GitHub status</button>
                    {!hud && [
                    "What should I improve?",
                    "What is the latest news?",
                    "What should I watch now?",
                    "What are my tasks?",
                    "Show my deadlines",
                    "How is my progress?",
                    listenOn ? "That's enough" : "Companion mode",
                    "Word of the day"
                    ].map((text) => <button type="button" key={text} onClick={() => processCommand(text)}>{text}</button>)}
                  </div>
                )}
                <form className="dock-form" onSubmit={(e) => { e.preventDefault(); if (commandText.trim()) { const val = commandText.trim(); setCommandText(""); processCommand(val); } }}>
                  <button type="button" className={`dock-btn ${micOn ? "on" : ""}`} onClick={microphoneToggle} aria-label={micOn ? "Turn microphone off" : "Turn microphone on"} title={micOn ? "Mic on" : "Mic off"}>{micOn ? <Mic size={17} /> : <MicOff size={17} />}</button>
                  <input
                    value={commandText}
                    onChange={(e) => setCommandText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        if (commandText.trim()) {
                          const val = commandText.trim();
                          setCommandText("");
                          processCommand(val);
                        }
                      }
                    }}
                    placeholder="Ask Aurora…"
                    aria-label="AURORA command"
                  />
                  <button
                    type="submit"
                    onClick={(e) => {
                      e.preventDefault();
                      if (commandText.trim()) {
                        const val = commandText.trim();
                        setCommandText("");
                        processCommand(val);
                      }
                    }}
                    className="dock-btn send"
                    aria-label="Send command"
                  >
                    <Send size={17} />
                  </button>
                  <button type="button" className={`dock-btn ${showLog ? "on" : ""}`} onClick={() => setShowLog((v) => !v)} aria-label="Toggle conversation log" title="Conversation log"><Terminal size={17} /></button>
                  <button type="button" className="dock-btn" onClick={() => { speechIdRef.current += 1; window.speechSynthesis?.cancel(); speakingRef.current = false; setSpeaking(false); setMuted((v) => !v); if (micWantedRef.current) resumeRecognition(); }} aria-label={muted ? "Unmute Aurora" : "Mute Aurora"} title={muted ? "Unmute" : "Mute"}>{muted ? <VolumeX size={17} /> : <Volume2 size={17} />}</button>
                </form>
              </div>
            </main>
            {section !== "brain" && <aside className="jv-right" aria-label="Status panels">
              <section className="jv-panel">
                <div className="jv-head">LIVE ALERTS<span>{overdue.length + dueToday.length} ACTIVE</span></div>
                {overdue.slice(0, 2).map((t) => <div className="jv-alert bad" key={t.id}><i /><div><strong>{t.title}</strong><small>OVERDUE · {t.due}</small></div></div>)}
                {dueToday.slice(0, 2).map((t) => <div className="jv-alert warn" key={t.id}><i /><div><strong>{t.title}</strong><small>DUE TODAY</small></div></div>)}
                <div className="jv-alert ok"><i /><div><strong>{paceNudge(stats)}</strong><small>STUDY PACE</small></div></div>
              </section>
              <section className="jv-panel">
                <div className="jv-head">TECH & CYBER NEWS<span>{news.at ? "HEADLINES" : "ASK AURORA"}</span></div>
                {news.items.length ? <><p className="news-panel-hint">Select a headline or ask for details by number.</p>{news.items.map((n, i) => (
                  <button type="button" className="news-item" key={n.link} onClick={() => processCommand(`Give me more details about news number ${i + 1}`)}><b>{i + 1}</b><span><strong>{n.title}</strong><small>{n.source}{n.ago ? ` · ${n.ago}` : ""}</small></span></button>
                ))}</> : <p className="plan-empty">Say “Aurora, what is the latest news?”</p>}
                <button type="button" className="news-btn" onClick={() => processCommand("What is the latest news?")}>Read headlines</button>
              </section>
              <section className="jv-panel">
                <div className="jv-head">ACTIVITY<span>RECENT</span></div>
                {finished.length ? finished.slice(-4).reverse().map((t) => <div className="jv-row" key={t.id}><i /><strong>{t.title}</strong><small className="okc">DONE</small></div>) : <p className="plan-empty">Finish a mission and it shows here.</p>}
              </section>
              <section className="jv-panel">
                <div className="jv-head">SHORTCUTS<span>TAP</span></div>
                <div className="shortcuts">{[["News", "What is the latest news?"], ["Tasks", "What are my tasks?"], [listenOn ? "End Rant" : "Companion", listenOn ? "That's enough" : "Companion mode"], ["Watch", "What should I watch now?"]].map(([l, c]) => <button type="button" key={l} onClick={() => processCommand(c)}>{l}</button>)}</div>
              </section>
              <section className="jv-panel">
                <div className="jv-head">WORD OF THE DAY<span>{todayLabel.toUpperCase()}</span></div>
                <h3 className="jv-word">{word.word}</h3><p className="hud-meaning">{word.meaning}</p>
              </section>
            </aside>}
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
