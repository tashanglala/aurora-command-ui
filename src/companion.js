// AURORA companion mode: the "I just need to rant / someone to listen" feature.
// Everything about it lives in this file so you can edit it without touching main.jsx.
// Nothing here is saved to disk. The conversation exists only in memory while the app is open.

/* ---- What Aurora says. Edit freely. ---- */
export const START_MESSAGE =
  "I'm here, and I'm listening. Say whatever you need.";
export const END_MESSAGE = "Okay. I’m back in assistant mode.";
// Shown instead of any AI answer if you ever say something about harming yourself.
// Check that the numbers are still current for where you live.
export const HELPLINE_MESSAGE =
  "I'm really glad you told me. I'm only an app and I can't be there with you, so please reach out to someone right now: a person you trust, or a crisis line. In the Philippines you can call the NCMH crisis hotline at 1553, or 911 if you're in immediate danger. I'll be here afterwards too.";

/* ---- How the AI should behave in this mode. ---- */
export const LISTEN_SYSTEM = `You are Aurora, a warm, steady friend who listens. The person is venting and just wants to be heard. Reply in at most three short spoken sentences. Reflect back what you heard in your own words and acknowledge the feeling, without agreeing with unfair claims about themselves. Do not give advice or fixes unless they ask. Do not mention tasks, study or productivity. Ask at most one gentle question, and only sometimes. No lists, no markdown, no emojis. Never tell them what to decide about big life choices. If they seem unsafe, gently encourage them to reach a trusted person or a local crisis line.`;
export const FAST_LISTEN_SYSTEM = `You are Aurora, a warm and steady listener. Give one short spoken sentence that reflects what the person shared and acknowledges how it felt. Give advice only if asked. Avoid agreeing with harsh self-judgments or telling them what to decide about major life choices. No lists, markdown, or emojis. If they seem unsafe, encourage them to contact someone they trust or a local crisis line.`;
export const COMPANION_WAIT_MS = 15000;
export const COMPANION_KEEP_ALIVE = "10m";

const sentences = new Intl.Segmenter("en", { granularity: "sentence" });

export function completeCompanionReply(text) {
  for (const { segment, index } of sentences.segment(text)) {
    const sentence = segment.trim();
    if (!/[.!?][”"']?$/.test(sentence) ||
        /\b(?:Mr|Mrs|Ms|Dr|Prof|St|vs|e\.g|i\.e)\.$/i.test(sentence)) continue;
    const reply = text.slice(0, index + segment.length).trim();
    if (reply.split(/\s+/).length >= 6) return reply;
  }
  return "";
}

export function selectCompanionModel(names, preferred) {
  if (preferred) return names.includes(preferred) ? preferred : "";
  return names.find((name) => /^llama3\.2:1b(?:-|$)/.test(name))
    || names.find((name) => /llama3|qwen|gemma|mistral|phi/i.test(name))
    || names[0];
}

/* ---- What phrases trigger it. Input is already lowercased with apostrophes removed. ---- */
const CRISIS_RE = /\b(kill myself|end my life|suicid\w*|want to die|hurt myself|self harm|dont want to live|no reason to live)\b/;
const START_RE = /\b(companion mode|start companion mode|enter companion mode|companion|be my companion|rant mode|start rant mode|vent mode|start vent mode|i need to rant|let me rant|i want to rant|i need to vent|let me vent|i want to vent|i just need someone to listen|just listen to me|listen to me)\b/;
const END_RE = /^(?:(?:okay|ok|alright|all right|please|aurora|orora) )*(?:(?:thats|that s|that is) enough(?: now)?|im done (?:venting|ranting)|stop listening|(?:end|stop) rant(?: mode)?|back to normal|im okay now|thanks aurora|(?:exit|stop|end) companion(?: mode)?|exit rant mode)(?: (?:please|aurora|orora|thank you))*$/;

export function isCompanionExitCommand(command) {
  return END_RE.test(command.replace(/[\s:-]+/g, " ").trim());
}

/** Returns "crisis" | "start" | "end" | "chat" | null for a normalized command. */
export function routeCompanion(q, active) {
  if (CRISIS_RE.test(q)) return "crisis";
  if (!active) return START_RE.test(q) ? "start" : null;
  return isCompanionExitCommand(q) ? "end" : "chat";
}
