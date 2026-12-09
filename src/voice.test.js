import assert from "node:assert/strict";
import test from "node:test";
import { chooseVoice, createDesktopRecognition, isFullWakeCommand, isWakeCommand, speechChunks, waitForVoices, WAKE_PHRASE } from "./voice.js";

test("recognizes the short wake phrase and the existing long forms", () => {
  for (const phrase of [
    WAKE_PHRASE, "Aurora, I’m here", "aurora im here", "Aurora: I am here.",
    "Hey Aurora, I'm here, wake up!", "Aurora, wake up. I’m here.", "Aurora, I’m hear",
  ]) assert.equal(isWakeCommand(phrase), true, phrase);

  for (const phrase of [
    "I am here", "Aurora, open my Second Brain", "Aurora, I'm here to work",
    "I told Aurora I'm here", "Stop, Aurora, I'm here",
  ]) assert.equal(isWakeCommand(phrase), false, phrase);
});

test("a transcript from the general speech recognizer must contain the full wake phrase", () => {
  assert.equal(isFullWakeCommand("Aurora, I'm here. Wake up!"), true);
  assert.equal(isFullWakeCommand("Aurora, wake up. I'm here."), true);
  assert.equal(isWakeCommand("Orora, I'm here. Wake up."), true);
  assert.equal(isFullWakeCommand("Orora, I'm here. Wake up."), true);
  assert.equal(isWakeCommand("Orora, I'm here."), false);
  assert.equal(isFullWakeCommand("Aurora, I'm here."), false);
  assert.equal(isFullWakeCommand("lower a lack"), false);
  assert.equal(isFullWakeCommand("I said Aurora I'm here wake up"), false);
});

test("switches from the wake grammar to dictation and forwards real speech events", () => {
  const calls = [];
  let send;
  const desktop = createDesktopRecognition({
    start: async (mode) => { calls.push(mode); },
    stop: () => { calls.push("stop"); },
    subscribe: (callback) => { send = callback; return () => { send = undefined; }; },
  });
  desktop.onspeechstart = () => { calls.push("detected"); };
  desktop.onnomatch = ({ text }) => { calls.push(text); };
  desktop.onresult = () => { calls.push("executed"); };

  desktop.start();
  send({ type: "speech" });
  send({ type: "unrecognized", text: "Laura on your" });
  send({ type: "unrecognized" });
  desktop.setMode("commands");
  desktop.setMode("commands");
  desktop.setMode("wake");
  desktop.abort();

  assert.deepEqual(calls, ["wake", "detected", "Laura on your", "", "commands", "wake", "stop"]);
});

test("keeps an explicit voice when available and chooses an English fallback", () => {
  const david = { name: "Microsoft David", lang: "en-US", default: true };
  const zira = { name: "Microsoft Zira", lang: "en-US" };
  const aria = { name: "Microsoft Aria Online (Natural)", lang: "en-US" };
  assert.equal(chooseVoice([david, zira, aria], zira.name), zira);
  assert.equal(chooseVoice([david, zira, aria], ""), aria);
  assert.equal(chooseVoice([david, zira], aria.name), zira);
  assert.equal(chooseVoice([david], ""), david);
  assert.equal(chooseVoice([], ""), null);
});

test("speech chunks keep each headline in its own caption segment", () => {
  const intro = "Here are the latest headlines.";
  const first = "Number 1: A short headline, from the first publisher.";
  const secondPrefix = `Number 2: ${"Longer headline ".repeat(9).trim()}?`;
  const secondEnd = "Its publisher adds more details about the story.";
  const outro = "Ask for more details by number.";
  assert.deepEqual(speechChunks([intro, first, `${secondPrefix} ${secondEnd}`, outro]), [
    { text: intro, segmentIndex: 0 },
    { text: first, segmentIndex: 1 },
    { text: secondPrefix, segmentIndex: 2 },
    { text: secondEnd, segmentIndex: 2 },
    { text: outro, segmentIndex: 3 },
  ]);
});

test("waits for a saved voice that arrives after the first catalog", async () => {
  const synth = new EventTarget();
  const voices = [{ name: "Microsoft Zira" }];
  synth.getVoices = () => voices;
  const ready = waitForVoices(synth, "Microsoft Aria");
  voices.push({ name: "Microsoft Aria" });
  synth.dispatchEvent(new Event("voiceschanged"));
  await ready;
});

test("delivers desktop transcripts and ignores start failures after the microphone is disabled", async () => {
  let send;
  let rejectStart;
  let stops = 0;
  const desktop = createDesktopRecognition({
    start: () => new Promise((resolve, reject) => { rejectStart = reject; }),
    stop: () => { stops += 1; },
    subscribe: (callback) => { send = callback; return () => { send = undefined; }; },
  });
  const recorded = [];
  desktop.onresult = (event) => recorded.push(event.results[0]);
  desktop.onerror = (event) => recorded.push(event);
  desktop.start();
  send({ type: "result", text: "Aurora, I'm here", isFinal: true });
  desktop.abort();
  rejectStart(new Error("worker stopped"));
  await Promise.resolve();
  assert.deepEqual(recorded, [{ 0: { transcript: "Aurora, I'm here" }, isFinal: true }]);
  assert.equal(stops, 1);
  assert.equal(send, undefined);
});
