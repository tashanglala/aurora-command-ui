// AURORA learning helpers: study path, pace tracking, word of the day, GitHub insights.
// Everything here is plain data + pure functions so it is easy to edit.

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

/** Next item: always the lowest unfinished level, random inside it. */
export function pickNext(history) {
  const done = doneIdSet(history);
  for (const level of CURRICULUM) {
    const left = level.items.filter((item) => !done.has(item.id));
    if (left.length) return { level, item: left[Math.floor(Math.random() * left.length)], review: false };
  }
  // Everything finished: allow review picks from any level.
  const all = CURRICULUM.flatMap((level) => level.items.map((item) => ({ level, item })));
  return { ...all[Math.floor(Math.random() * all.length)], review: true };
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

/* -------------------------------------------------------------- GitHub insight
   Uses GitHub's public REST API (no login, 60 requests/hour). It only sees public
   repositories and their metadata. It does NOT read or review your code. */
export async function fetchRepos(user) {
  const res = await fetch(`https://api.github.com/users/${encodeURIComponent(user)}/repos?per_page=100&sort=pushed`);
  if (res.status === 404) throw new Error("GitHub user not found. Check the username.");
  if (res.status === 403) throw new Error("GitHub's hourly request limit was reached. Try again later.");
  if (!res.ok) throw new Error(`GitHub returned an error (${res.status}).`);
  const data = await res.json();
  return data
    .filter((repo) => !repo.fork)
    .map((repo) => ({
      name: repo.name,
      description: repo.description || "",
      language: repo.language || "",
      pushedAt: repo.pushed_at,
      stars: repo.stargazers_count,
      issues: repo.open_issues_count,
      topics: repo.topics || [],
      license: Boolean(repo.license),
      url: repo.html_url,
    }));
}

export function daysSince(iso, now = Date.now()) {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 86400000));
}

export function agoText(days) {
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}

const nameList = (repos) => `${repos.slice(0, 3).map((r) => r.name).join(", ")}${repos.length > 3 ? " and others" : ""}`;

export function repoInsights(repos, now = Date.now()) {
  if (!repos.length) return { headline: "No public repositories were found.", tips: [], sorted: [] };
  const sorted = [...repos].sort((a, b) => new Date(b.pushedAt) - new Date(a.pushedAt));
  const counts = {};
  repos.forEach((r) => { if (r.language) counts[r.language] = (counts[r.language] || 0) + 1; });
  const langs = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([lang, n]) => `${lang} (${n})`);
  const newest = sorted[0];
  const headline = `${repos.length} public repositories. Most recently updated: ${newest.name}, ${agoText(daysSince(newest.pushedAt, now))}. Top languages: ${langs.join(", ") || "none detected"}.`;

  const tips = [];
  const noDescription = repos.filter((r) => !r.description);
  const noTopics = repos.filter((r) => !r.topics.length);
  const noLicense = repos.filter((r) => !r.license);
  const stale = repos.filter((r) => daysSince(r.pushedAt, now) > 60);
  if (noDescription.length) tips.push(`Add a one-line description to ${nameList(noDescription)}.`);
  if (noTopics.length) tips.push(`Add topics such as cybersecurity or react to ${nameList(noTopics)} so recruiters can find them.`);
  if (noLicense.length) tips.push(`Add a license to ${nameList(noLicense)}.`);
  if (stale.length) tips.push(`${stale.length} ${stale.length === 1 ? "repository hasn't" : "repositories haven't"} changed in over 60 days (${nameList(stale)}). Finish, archive or pin your best work.`);
  if (!tips.length) tips.push("Your repositories look well maintained. Pin your top six on your profile.");
  return { headline, tips, sorted };
}
