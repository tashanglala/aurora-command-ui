// AURORA companion mode: the "I just need to rant / someone to listen" feature.
// Everything about it lives in this file so you can edit it without touching main.jsx.
// Nothing here is saved to disk. The conversation exists only in memory while the app is open.

/* ---- What Aurora says. Edit freely. ---- */
export const START_MESSAGE =
  "I'm here, and I'm listening. Say whatever you need. There's no rush, and I won't bring up tasks. Say that's enough when you're done.";
export const END_MESSAGE = "Okay. I'm glad you let it out. I'm here whenever you need me.";
// Shown instead of any AI answer if you ever say something about harming yourself.
// Check that the numbers are still current for where you live.
export const HELPLINE_MESSAGE =
  "I'm really glad you told me. I'm only an app and I can't be there with you, so please reach out to someone right now: a person you trust, or a crisis line. In the Philippines you can call the NCMH crisis hotline at 1553, or 911 if you're in immediate danger. I'll be here afterwards too.";

/* ---- How the AI should behave in this mode. ---- */
export const LISTEN_SYSTEM = `You are Aurora, a warm, steady friend who listens. The person is venting and just wants to be heard. Reply in at most three short spoken sentences. Reflect back what you heard in your own words and acknowledge the feeling, without agreeing with unfair claims about themselves. Do not give advice or fixes unless they ask. Do not mention tasks, study or productivity. Ask at most one gentle question, and only sometimes. No lists, no markdown, no emojis. Never tell them what to decide about big life choices. If they seem unsafe, gently encourage them to reach a trusted person or a local crisis line.`;

/* ---- What phrases trigger it. Input is already lowercased with apostrophes removed. ---- */
const CRISIS_RE = /\b(kill myself|end my life|suicid\w*|want to die|hurt myself|self harm|dont want to live|no reason to live)\b/;
const START_RE = /\b(companion mode|start companion mode|enter companion mode|companion|be my companion|rant mode|start rant mode|vent mode|start vent mode|i need to rant|let me rant|i want to rant|i need to vent|let me vent|i want to vent|i just need someone to listen|just listen to me|listen to me)\b/;
const END_RE = /\b(thats enough|im done venting|im done ranting|stop listening|end rant|back to normal|im okay now|thanks aurora|exit companion mode|stop companion mode|end companion mode|stop companion|exit rant mode)\b/;

/** Returns "crisis" | "start" | "end" | "chat" | null for a normalized command. */
export function routeCompanion(q, active) {
  if (CRISIS_RE.test(q)) return "crisis";
  if (!active) return START_RE.test(q) ? "start" : null;
  return END_RE.test(q) ? "end" : "chat";
}
