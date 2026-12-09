import { AURORA_PREFIX, isStopCommand } from "./commandFocus.js";
import { isCompanionExitCommand } from "./companion.js";

export const WAKE_PHRASE = "Aurora, I’m here, wake up";

export function normalize(text) {
  return String(text)
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9\s:-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const PRESENT = "(?:im|i am|i m) (?:here|hear)";
const WAKE = "wake ?up";
const GREETING = "(?:(?:hey|hi|ok|okay) )?";
// The English recognizer can spell the name "Orora". Require the rest of the full phrase.
const FULL_WAKE_COMMAND = new RegExp(`^${GREETING}(?:aurora|orora) (?:${PRESENT} ${WAKE}|${WAKE} ${PRESENT})$`);
const SHORT_WAKE_COMMAND = new RegExp(`^${GREETING}aurora ${PRESENT}$`);

function fuzzyWakeMatch(phrase, includeWake = true) {
  const words = phrase.split(/\s+/).filter(Boolean);
  const targets = includeWake
    ? [["aurora", "orora"], ["im", "i am", "i m"], ["here", "hear"], ["wake"], ["up", "wakeup"]]
    : [["aurora"], ["im", "i am", "i m"], ["here", "hear"]];
  const first = words.findIndex((word) => word === "aurora" || word === "orora");
  if (first < 0 || words.slice(0, first).some((word) => !["hey", "hi", "ok", "okay"].includes(word))) return false;
  let cursor = first;
  for (const choices of targets) {
    let found = false;
    for (let index = cursor; index < Math.min(words.length, cursor + 3); index++) {
      for (const choice of choices) {
        const parts = choice.split(" ");
        if (words.slice(index, index + parts.length).join(" ") === choice) {
          cursor = index + parts.length;
          found = true;
          break;
        }
      }
      if (found) break;
    }
    if (!found) return false;
  }
  return includeWake ? true : cursor === words.length;
}

function normalizeWakePhrase(text) {
  return normalize(text).replace(/\s*[:-]+\s*/g, " ").trim();
}

export function isFullWakeCommand(text) {
  const phrase = normalizeWakePhrase(text);
  return FULL_WAKE_COMMAND.test(phrase) || fuzzyWakeMatch(phrase);
}

export function isWakeCommand(text) {
  const phrase = normalizeWakePhrase(text);
  return FULL_WAKE_COMMAND.test(phrase) || SHORT_WAKE_COMMAND.test(phrase) || fuzzyWakeMatch(phrase, false);
}

export function shouldAcceptVoiceResult(text, { isFinal, echoWindow, companionActive, spokenText = "" }) {
  if (!echoWindow) return true;
  if (!isFinal) return false;
  if (companionActive && isCompanionExitCommand(text.replace(AURORA_PREFIX, ""))) {
    return !isCompanionExitCommand(normalize(spokenText));
  }
  return (AURORA_PREFIX.test(text) && !isWakeCommand(text)) || isStopCommand(text);
}

export function speechChunks(segments) {
  return segments.flatMap((text, segmentIndex) => {
    // Short chunks avoid Chrome cutting off long replies.
    const sentences = text.match(/[^.!?]+[.!?]*\s*/g) || [text];
    const chunks = [];
    let current = "";
    for (const sentence of sentences) {
      if ((current + sentence).length > 170 && current) {
        chunks.push({ text: current.trim(), segmentIndex });
        current = sentence;
      } else {
        current += sentence;
      }
    }
    if (current.trim()) chunks.push({ text: current.trim(), segmentIndex });
    return chunks;
  });
}

const FEMALE_PREFS = [/aria/i, /jenny/i, /michelle/i, /\bana\b/i, /sonia/i, /libby/i, /zira/i, /hazel/i, /susan/i, /samantha/i, /karen/i, /moira/i, /tessa/i, /google us english/i, /female/i];
const MALE_NAMES = /\b(david|mark|guy|ryan|george|james|richard|alex|daniel|fred|tom|eric|brian|christopher|roger|steffan|thomas|oliver|liam|davis)\b/i;

export function chooseVoice(voices, wanted) {
  const selected = wanted && voices.find((voice) => voice.name === wanted);
  if (selected) return selected;

  const english = voices.filter((voice) => /^en\b|^en-/i.test(voice.lang));
  const preferred = english.filter((voice) => !MALE_NAMES.test(voice.name));
  for (const pattern of FEMALE_PREFS) {
    const match = preferred.find((voice) => pattern.test(voice.name));
    if (match) return match;
  }
  return english.find((voice) => voice.default) || english[0] || null;
}

export function waitForVoices(synth, wanted) {
  const ready = () => {
    const voices = synth.getVoices();
    return wanted ? voices.some((voice) => voice.name === wanted) : voices.length > 0;
  };
  if (ready()) return Promise.resolve();

  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timeout);
      synth.removeEventListener("voiceschanged", refresh);
      resolve();
    };
    const refresh = () => { if (ready()) finish(); };
    const timeout = setTimeout(finish, 400);
    synth.addEventListener("voiceschanged", refresh);
  });
}

export function createDesktopRecognition(bridge, mode = "wake") {
  let unsubscribe;
  let generation = 0;
  const startWorker = () => {
    const started = ++generation;
    bridge.start(mode).catch(() => {
      if (unsubscribe && generation === started) recognition.onerror?.({ error: "service-not-allowed" });
    });
  };
  const recognition = {
    setMode(nextMode) {
      if (nextMode === mode) return;
      mode = nextMode;
      if (unsubscribe) startWorker();
    },
    start() {
      if (unsubscribe) return;
      unsubscribe = bridge.subscribe((event) => {
        if (event.type === "start") recognition.onstart?.();
        else if (event.type === "speech") recognition.onspeechstart?.();
        else if (event.type === "unrecognized") recognition.onnomatch?.({ text: event.text || "" });
        else if (event.type === "result") {
          recognition.onresult?.({
            resultIndex: 0,
            results: [{ 0: { transcript: event.text }, isFinal: event.isFinal }],
          });
        } else if (event.type === "error") recognition.onerror?.(event);
        else if (event.type === "end") {
          unsubscribe?.();
          unsubscribe = undefined;
          recognition.onend?.();
        }
      });
      startWorker();
    },
    abort() {
      if (!unsubscribe) return;
      unsubscribe();
      unsubscribe = undefined;
      bridge.stop();
    },
  };
  return recognition;
}
