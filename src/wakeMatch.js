import { normalize, WAKE_PHRASE } from "./voice.js";

const TARGET = [
  { accepts: ["aurora", "orora"] },
  { accepts: ["im", "i am", "i m"] },
  { accepts: ["here", "hear"] },
  { accepts: ["wake"] },
  { accepts: ["up"] },
];

export const WAKE_WORDS = WAKE_PHRASE.replace(/[,.!?]/g, "").split(/\s+/);

function tokens(text) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const list = [];
  words.forEach((word, index) => {
    const clean = normalize(word);
    if (!clean) return;
    if (clean === "wakeup") {
      list.push({ text: "wake", words: [index] }, { text: "up", words: [index] });
      return;
    }
    for (const part of clean.split(" ")) list.push({ text: part, words: [index] });
  });
  for (let i = 0; i < list.length - 1; i++) {
    if (list[i].text === "i" && (list[i + 1].text === "am" || list[i + 1].text === "m")) {
      const first = list[i], second = list[i + 1];
      list.splice(i, 2, { text: `i ${second.text}`, words: [...first.words, ...second.words] });
    }
  }
  return { words, list };
}

export function matchWakePhrase(text) {
  const { words, list } = tokens(text);
  const targetHits = TARGET.map(() => false);
  const wordHits = words.map(() => false);
  let next = 0;
  for (const token of list) {
    for (let index = next; index < TARGET.length; index++) {
      if (!TARGET[index].accepts.includes(token.text)) continue;
      targetHits[index] = true;
      for (const word of token.words) wordHits[word] = true;
      next = index + 1;
      break;
    }
  }
  return { words, targetHits, wordHits, matched: targetHits.filter(Boolean).length, total: TARGET.length };
}
