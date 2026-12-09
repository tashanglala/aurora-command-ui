// AURORA learning helpers: study path, pace tracking, word of the day, and tech news.
// Everything here is plain data + pure functions so it is easy to edit.

import { ollamaRequest } from "./ollamaTransport.js";

export const STORE = {
  watch: "aurora.v2.watch",
  links: "aurora.v2.links",
  gh: "aurora.v2.github",
};

export function load(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { /* storage full or blocked */ }
}

/* ---------------------------------------------------------------- study path
   Aurora always starts at Level 1 (Introduction) and only moves on once every
   item in a level is marked finished. Items are picked at random inside the
   current level. "video" and "playlist" links are fixed; "search" items open
   YouTube results for that topic so the link can never go stale.
   Add, remove or reorder items freely. Each id must be unique. */
const yt = (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;

export const CURRICULUM = [
  {
    id: "L1",
    name: "Level 1 · Introduction",
    items: [
      { id: "l1-messer-orientation", kind: "video", title: "Professor Messer: How to Pass Your SY0-701 Security+ Exam (course orientation)", url: "https://www.youtube.com/watch?v=KiEptGbnEBc" },
      { id: "l1-meinel-playlist", kind: "playlist", title: "Internet Security for Beginners (Dr. Christoph Meinel)", url: "https://www.youtube.com/playlist?list=PLoOmvuyo5UAdsi-IacgZJQF1MRw0Ee-HH" },
      { id: "l1-what-is", kind: "search", title: "What is cybersecurity for beginners", url: yt("what is cybersecurity for beginners") },
      { id: "l1-full-intro", kind: "search", title: "Introduction to cybersecurity full course for beginners", url: yt("introduction to cybersecurity full course for beginners") },
      { id: "l1-cia", kind: "search", title: "CIA triad explained simply", url: yt("CIA triad confidentiality integrity availability explained") },
    ],
  },
  {
    id: "L2",
    name: "Level 2 · Core concepts",
    items: [
      { id: "l2-messer-playlist", kind: "playlist", title: "Professor Messer SY0-701 Security+ course (start at 1.1 Security Controls)", url: "https://www.youtube.com/playlist?list=PLG49S3nxzAnl4QDVqK-hOnoqcSKEIDDuv" },
      { id: "l2-attacks", kind: "search", title: "Common cyber attacks explained: phishing, malware, ransomware", url: yt("common cyber attacks explained phishing malware ransomware") },
      { id: "l2-networking", kind: "search", title: "Networking basics for cybersecurity (OSI and TCP/IP)", url: yt("networking basics for cybersecurity beginners OSI TCP/IP") },
      { id: "l2-crypto", kind: "search", title: "Cryptography basics: encryption and hashing", url: yt("cryptography basics encryption hashing explained") },
      { id: "l2-owasp", kind: "search", title: "OWASP Top 10 explained for beginners", url: yt("OWASP Top 10 explained for beginners") },
    ],
  },
  {
    id: "L3",
    name: "Level 3 · Hands-on and blue team",
    items: [
      { id: "l3-linux", kind: "search", title: "Linux command line for cybersecurity beginners", url: yt("linux command line for cybersecurity beginners") },
      { id: "l3-wireshark", kind: "search", title: "Wireshark tutorial for beginners", url: yt("Wireshark tutorial for beginners") },
      { id: "l3-soc", kind: "search", title: "SOC analyst basics", url: yt("SOC analyst basics for beginners") },
      { id: "l3-siem", kind: "search", title: "SIEM tutorial for beginners", url: yt("SIEM tutorial for beginners Wazuh Splunk") },
      { id: "l3-thm", kind: "search", title: "TryHackMe beginner walkthrough", url: yt("TryHackMe pre security beginner walkthrough") },
    ],
  },
];

const doneIdSet = (history) => new Set(history.filter((h) => h.finishedAt).map((h) => h.id));

/** Next item: always the lowest unfinished level, random inside it.
 *  Items Aurora can play directly (a video or playlist, or any topic when a YouTube key is set)
 *  are preferred. A topic search is only used as a last resort when there is no key. */
export function pickNext(history, hasKey = false) {
  const done = doneIdSet(history);
  const choose = (list) => list[Math.floor(Math.random() * list.length)];
  for (const level of CURRICULUM) {
    const left = level.items.filter((item) => !done.has(item.id));
    if (!left.length) continue;
    const playable = left.filter((item) => item.kind !== "search" || hasKey);
    return { level, item: choose(playable.length ? playable : left), review: false };
  }
  // Everything finished: allow review picks from any level.
  const all = CURRICULUM.flatMap((level) => level.items.map((item) => ({ level, item })));
  const pool = all.filter(({ item }) => item.kind !== "search" || hasKey);
  return { ...choose(pool.length ? pool : all), review: true };
}

/** Finds embeddable videos on a topic with the YouTube Data API (needs a free API key). */
export async function searchYouTube(query, key, signal) {
  const params = new URLSearchParams({
    part: "snippet", type: "video", videoEmbeddable: "true", safeSearch: "strict",
    relevanceLanguage: "en", maxResults: "10", q: query, key,
  });
  const timeout = AbortSignal.timeout(4000);
  const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!res.ok) {
    let reason = `YouTube returned an error (${res.status}).`;
    try {
      const body = await res.json();
      const msg = body?.error?.message;
      if (msg) reason = msg.replace(/<[^>]+>/g, "").slice(0, 160);
    } catch { /* keep generic reason */ }
    throw new Error(reason);
  }
  const data = await res.json();
  return (data.items || [])
    .filter((item) => item?.id?.videoId)
    .map((item) => ({ id: item.id.videoId, title: item.snippet?.title || "YouTube video", channel: item.snippet?.channelTitle || "" }));
}

export function levelProgress(history) {
  const done = doneIdSet(history);
  for (const level of CURRICULUM) {
    const finished = level.items.filter((item) => done.has(item.id)).length;
    if (finished < level.items.length) {
      return { current: level, finished, total: level.items.length, text: `You're on ${level.name}: ${finished} of ${level.items.length} finished.` };
    }
  }
  return { current: null, finished: 0, total: 0, text: "You've finished every level on the path. New picks are reviews." };
}

/* ---------------------------------------------------------------------- pace */
const dayKey = (time) => {
  const d = new Date(time);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

export const sessionMinutes = (entry) =>
  Math.min(180, Math.max(1, Math.round((entry.finishedAt - entry.startedAt) / 60000)));

export function paceStats(history, now = Date.now()) {
  const done = history.filter((h) => h.finishedAt);
  const week = done.filter((h) => now - h.finishedAt <= 7 * 86400000).length;
  const avg = done.length ? Math.round(done.reduce((sum, h) => sum + sessionMinutes(h), 0) / done.length) : 0;
  const days = new Set(done.map((h) => dayKey(h.finishedAt)));
  let streak = 0;
  const cursor = new Date(now);
  if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (days.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return { total: done.length, week, avg, streak };
}

export function paceNudge(stats) {
  if (!stats.total) return "Ask me what to watch and we'll start at the introduction.";
  if (stats.week === 0) return "Nothing finished in the last 7 days. One short video today restarts your pace.";
  if (stats.streak >= 3) return "Strong rhythm. Keep the streak going.";
  return "Steady progress. One more session keeps the momentum.";
}

/* ------------------------------------------------------------ word of the day */
export const WORDS = [
  { word: "Resilience", meaning: "Recovering quickly after a setback.", line: "A failed lab is only data. Reset it and run it again." },
  { word: "Perseverance", meaning: "Continuing steadily despite difficulty.", line: "Hard topics get easier one repeated session at a time." },
  { word: "Curiosity", meaning: "A strong desire to learn how things work.", line: "Ask how it works, then ask how it breaks." },
  { word: "Discipline", meaning: "Doing the work whether or not you feel like it.", line: "Thirty focused minutes beat three hours of waiting for motivation." },
  { word: "Momentum", meaning: "The force built by steady progress.", line: "Finish one small task now and the next one starts easier." },
  { word: "Clarity", meaning: "Seeing what matters without the noise.", line: "Name today's most important task, then start there." },
  { word: "Tenacity", meaning: "Holding firmly to a goal.", line: "Stay with the problem a little longer than is comfortable." },
  { word: "Initiative", meaning: "Acting before you are told to.", line: "Start the project nobody has assigned you yet." },
  { word: "Mastery", meaning: "Deep skill built through practice.", line: "Mastery is many small reps nobody saw." },
  { word: "Patience", meaning: "Calm persistence while results take time.", line: "Skills compound quietly before they show." },
  { word: "Courage", meaning: "Acting well in spite of fear.", line: "Submit the application, push the repo, ask the question." },
  { word: "Consistency", meaning: "Showing up the same way again and again.", line: "A small daily habit outruns a big occasional effort." },
  { word: "Growth", meaning: "Becoming more capable over time.", line: "You are allowed to be a beginner at something you chose." },
  { word: "Craft", meaning: "Skilled, careful work done with pride.", line: "Clean code and clear notes are part of the job." },
  { word: "Vigilance", meaning: "Careful attention to possible trouble.", line: "Good defenders notice the small thing that looks off." },
  { word: "Adaptability", meaning: "Adjusting well to new conditions.", line: "When the plan breaks, change the plan, not the goal." },
  { word: "Resourcefulness", meaning: "Finding clever ways to solve problems.", line: "No lab? Build one with what you have." },
  { word: "Integrity", meaning: "Doing the right thing when no one is watching.", line: "Trust is the first thing a security professional protects." },
  { word: "Ambition", meaning: "A strong drive to achieve something.", line: "Aim at the role you want, then study like you already have it." },
  { word: "Endurance", meaning: "Lasting through a long effort.", line: "Long courses are finished one lesson at a time." },
  { word: "Humility", meaning: "Recognising how much there is still to learn.", line: "The best analysts keep asking what they missed." },
  { word: "Purpose", meaning: "The reason you do the work.", line: "Remember why you started this path." },
  { word: "Progress", meaning: "Forward movement, however small.", line: "Done and imperfect beats perfect and unstarted." },
  { word: "Ingenuity", meaning: "Original, inventive thinking.", line: "Combine two ideas you already know into something new." },
  { word: "Composure", meaning: "Staying calm under pressure.", line: "In an incident or an exam, breathe first, then triage." },
  { word: "Dedication", meaning: "Committing time and effort to something.", line: "Protect your study hours like an appointment." },
  { word: "Boldness", meaning: "Willingness to take a confident step.", line: "Try the harder lab this week." },
  { word: "Foresight", meaning: "Thinking ahead about what could happen.", line: "Plan for the failure before it arrives." },
  { word: "Stamina", meaning: "The energy to keep going.", line: "Rest is part of training. Sleep counts as study." },
  { word: "Focus", meaning: "Directing attention to one thing.", line: "Close the extra tabs and finish one video." },
  { word: "Diligence", meaning: "Careful, steady effort.", line: "Check your work twice, especially the details." },
];

/** Same word all day, a new one each day. `day` is a YYYY-MM-DD string. */
export function wordOfTheDay(day) {
  const [y, m, d] = day.split("-").map(Number);
  const dayNumber = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  return WORDS[dayNumber % WORDS.length];
}

function agoText(days) {
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}

/* ------------------------------------------------------------------ tech news
   Reads public RSS feeds through rss2json.com (a free service that adds the CORS
   headers browsers need). Falls back to Hacker News search if the feeds fail.
   Uses the article text available in the publisher's feed. Nothing about you is sent,
   but those services can see your IP address. */
const FEEDS = {
  cyber: [
    ["The Hacker News", "https://feeds.feedburner.com/TheHackersNews"],
    ["BleepingComputer", "https://www.bleepingcomputer.com/feed/"],
    ["Krebs on Security", "https://krebsonsecurity.com/feed/"],
  ],
  tech: [
    ["Ars Technica", "https://feeds.arstechnica.com/arstechnica/technology-lab"],
    ["The Verge", "https://www.theverge.com/rss/index.xml"],
    ["TechCrunch", "https://techcrunch.com/feed/"],
  ],
};
const newsCache = {};

export const NEWS_BRIEFING_COUNT = 5;
const NEWS_NUMBERS = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty",
];
const STORY_NUMBER = `(-?\\d+|${NEWS_NUMBERS.join("|")})\\b`;
const STORY_NOUN = "(?:news(?: (?:story|item|headline|article))?|stories|story|headlines?|item|article)";
const NUMBERED_STORY = new RegExp(`\\b${STORY_NOUN} (?:(?:number|no) )?${STORY_NUMBER}`);
const DIRECT_STORY = new RegExp(`^(?:the )?${STORY_NOUN} `);
const FOLLOWUP_NUMBER = new RegExp(`(?:^|\\b(?:about|on|details?|read|open|summari[sz]e|explain) (?:the )?)number ${STORY_NUMBER}`);

export function parseNewsFollowup(normalized) {
  const query = normalized.replace(/^(?:(?:hey|ok|okay) )?aurora\b\s*/, "")
    .replace(/^(?:please )?(?:(?:can|could|would|will) you )?(?:please )?/, "");
  const hasAction = /^(?:give|tell|read|open|show|summari[sz]e|summary|explain|details?|more|what|i (?:want|need|would like))\b/.test(query);
  const match = (hasAction || DIRECT_STORY.test(query) ? query.match(NUMBERED_STORY) : null)
    || (hasAction || query.startsWith("number ") ? query.match(FOLLOWUP_NUMBER) : null);
  if (!match) return null;
  const value = match[1];
  const asWord = NEWS_NUMBERS.indexOf(value);
  return { number: asWord < 0 ? Number(value) : asWord, open: /^open\b/.test(query) };
}

const FEED_ENTITIES = { amp: "&", quot: '"', apos: "'", nbsp: " ", lt: "<", gt: ">", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", mdash: "—", ndash: "–" };

function feedText(html) {
  if (typeof html !== "string") return "";
  return html.replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (entity, name) => {
      if (name.startsWith("#")) {
        const code = name[1].toLowerCase() === "x" ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
      }
      const key = name.toLowerCase();
      return Object.hasOwn(FEED_ENTITIES, key) ? FEED_ENTITIES[key] : entity;
    })
    .replace(/\s+/g, " ").trim();
}

function shortenExcerpt(text, length) {
  if (text.length <= length) return text;
  const excerpt = text.slice(0, length);
  const sentenceEnd = [...excerpt.matchAll(/[.!?](?=\s|$)/g)].at(-1)?.index ?? -1;
  if (sentenceEnd >= length * 0.6) return excerpt.slice(0, sentenceEnd + 1);
  const wordEnd = excerpt.lastIndexOf(" ");
  return `${excerpt.slice(0, wordEnd > 0 ? wordEnd : length)}…`;
}

export function cleanSummary(html) {
  return shortenExcerpt(feedText(html), 300);
}

function sourceUrl(value) {
  try {
    const url = new URL(value);
    if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch { /* A feed entry can be missing a valid URL. */ }
  return "";
}

function agoLabel(ms, now = Date.now()) {
  const h = Math.max(0, Math.floor((now - ms) / 3600000));
  if (h < 1) return "just now";
  if (h < 24) return `${h}h ago`;
  return agoText(Math.floor(h / 24));
}

async function fetchFallbackNews(kind, signal) {
  const query = kind === "cyber" ? "cybersecurity" : "technology";
  const res = await fetch(`https://hn.algolia.com/api/v1/search_by_date?query=${query}&tags=story&hitsPerPage=12`, { signal });
  if (!res.ok) throw new Error("News sources are unreachable.");
  const data = await res.json();
  return data.hits.map((hit) => {
    const body = feedText(hit.story_text);
    return {
      title: feedText(hit.title), source: "Hacker News",
      link: sourceUrl(hit.url) || (/^\d+$/.test(hit.objectID) ? `https://news.ycombinator.com/item?id=${hit.objectID}` : ""),
      time: hit.created_at_i * 1000 || 0,
      summary: shortenExcerpt(body, 300),
      details: shortenExcerpt(body, 720),
    };
  }).filter((item) => item.title && item.link);
}

export async function fetchNews(kind = "cyber", signal) {
  signal?.throwIfAborted();
  const cached = newsCache[kind];
  if (cached && Date.now() - cached.at < 15 * 60000) return cached.items;

  const request = new AbortController();
  const requestSignals = [request.signal, AbortSignal.timeout(5000)];
  if (signal) requestSignals.push(signal);
  const active = AbortSignal.any(requestSignals);
  const feedSignal = AbortSignal.any([active, AbortSignal.timeout(2500)]);
  let hasFeedItems = false;
  let fallback;
  function startFallback() {
    if (!fallback) {
      fallback = fetchFallbackNews(kind, active);
      // The fallback can reject before the primary feed requests have settled.
      fallback.catch(() => {});
    }
    return fallback;
  }

  const fallbackTimer = setTimeout(() => {
    if (!hasFeedItems && !active.aborted) startFallback();
  }, 1200);
  let items;
  try {
    const settled = await Promise.allSettled(FEEDS[kind].map(async ([source, url]) => {
      const res = await fetch(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(url)}`, { signal: feedSignal });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      if (data.status !== "ok") throw new Error("feed");
      const batch = data.items.slice(0, 8).map((item) => {
        const description = feedText(item.description);
        const content = feedText(item.content);
        const title = feedText(item.title);
        const longer = content.length > description.length ? content : description;
        return {
          title, source, link: sourceUrl(item.link),
          time: Date.parse((item.pubDate || "").replace(" ", "T").replace(/(\d{2}:\d{2}:\d{2})$/, "$1Z")) || 0,
          summary: shortenExcerpt(description || content, 300),
          details: longer === title ? "" : shortenExcerpt(longer, 720),
        };
      }).filter((item) => item.title && item.link);
      if (batch.length) hasFeedItems = true;
      return batch;
    }));
    active.throwIfAborted();
    items = settled.filter((result) => result.status === "fulfilled").flatMap((result) => result.value);
    if (!items.length) items = await startFallback();
    active.throwIfAborted();
  } finally {
    clearTimeout(fallbackTimer);
    request.abort();
  }

  const seen = new Set();
  items = items.sort((a, b) => b.time - a.time).filter((n) => {
    const title = n.title.toLowerCase();
    if (seen.has(title) || seen.has(n.link)) return false;
    seen.add(title);
    seen.add(n.link);
    return true;
  }).slice(0, NEWS_BRIEFING_COUNT)
    .map((n) => ({ ...n, ago: n.time ? agoLabel(n.time) : "" }));
  if (!items.length) throw new Error("No headlines found.");
  newsCache[kind] = { at: Date.now(), items };
  return items;
}

/* ------------------------------------------------------------ local AI (Ollama)
   Talks to Ollama running on THIS computer (http://127.0.0.1:11434). Nothing is
   sent to the internet. Install from ollama.com, then run: ollama pull llama3.2 */
const aiError = (code, message) => Object.assign(new Error(message), { code });

export async function listOllamaModels(signal) {
  let res;
  const timeout = AbortSignal.timeout(5000);
  try {
    res = await ollamaRequest("/api/tags", {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch {
    signal?.throwIfAborted();
    throw aiError("no-ollama", "Start Ollama on this device and try again.");
  }
  if (!res.ok) throw aiError("no-ollama", "Ollama did not answer.");
  const names = ((await res.json()).models || []).filter((model) => typeof model.name === "string" &&
    !/(?:[:\-])cloud(?:$|:)/i.test(model.name) && !model.remote_host && !model.remote_model).map((model) => model.name);
  if (!names.length) throw aiError("no-model", "Install a local model in Ollama and try again.");
  return names;
}

export async function preloadOllamaModel(model, { keepAlive, signal }) {
  const res = await ollamaRequest("/api/chat", {
    method: "POST", headers: { "Content-Type": "application/json" }, signal,
    body: JSON.stringify({ model, messages: [], stream: false, keep_alive: keepAlive }),
  });
  if (!res.ok) throw aiError("failed", "Ollama could not load the model.");
  await res.body?.cancel();
}

const cleanAiReply = (value) => value.replace(/[*#_`>]/g, "").replace(/\s+/g, " ").trim().slice(0, 900);

async function* ollamaRecords(body) {
  const decoder = new TextDecoder();
  let pending = "";
  for await (const chunk of body) {
    pending += decoder.decode(chunk, { stream: true });
    let newline;
    while ((newline = pending.indexOf("\n")) >= 0) {
      const line = pending.slice(0, newline).trim();
      pending = pending.slice(newline + 1);
      if (line.length > 1_000_000) throw aiError("failed", "Ollama reply record was too large.");
      if (line) yield JSON.parse(line);
    }
    if (pending.length > 1_000_000) throw aiError("failed", "Ollama reply record was too large.");
  }
  pending += decoder.decode();
  if (pending.trim()) yield JSON.parse(pending);
}

export async function askOllama({
  model, system, messages, requireLocal = false, signal, onUpdate, completeReply, options, keepAlive, think,
}) {
  if (requireLocal) {
    const res = await ollamaRequest("/api/show", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model }),
      signal,
    });
    if (!res.ok) throw aiError("model-check", "I couldn't verify the selected Ollama model. Choose an installed local model in Second Brain.");
    const details = await res.json();
    if (details.remote_model || details.remote_host || /(?:[:\-])cloud(?:$|:)/i.test(model)) {
      throw aiError("model-check", "Choose an installed local Ollama model to use your Second Brain.");
    }
  }
  const res = await ollamaRequest("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      model, stream: Boolean(onUpdate || completeReply), messages: [{ role: "system", content: system }, ...messages],
      options: { temperature: 0.6, num_predict: 280, ...options }, keep_alive: keepAlive, think,
    }),
  });
  if (!res.ok) throw aiError("failed", `Ollama returned ${res.status}.`);
  let answer = "";
  if ((onUpdate || completeReply) && res.body && !res.headers.get("content-type")?.includes("application/json")) {
    let done = false;
    for await (const record of ollamaRecords(res.body)) {
      signal?.throwIfAborted();
      if (record.error) throw aiError("failed", "Ollama couldn't finish the reply.");
      if (requireLocal && (record.remote_host || record.remote_model)) throw aiError("model-check", "Choose an installed local Ollama model to use your Second Brain.");
      const chunk = record.message?.content;
      if (typeof chunk === "string" && chunk && answer.length < 9000) {
        answer += chunk;
        const partial = cleanAiReply(answer);
        const completed = completeReply?.(partial);
        if (completed) return completed;
        onUpdate?.(partial);
      }
      if (record.done === true) { done = true; break; }
    }
    if (!done) throw aiError("failed", "Ollama closed before finishing the reply.");
  } else {
    const data = await res.json();
    answer = data.message?.content || "";
  }
  signal?.throwIfAborted();
  const text = cleanAiReply(answer);
  if (!text) throw aiError("failed", "Empty answer.");
  return text;
}
