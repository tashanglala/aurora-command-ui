import React, { useEffect, useRef, useState } from "react";
import { AudioLines } from "lucide-react";
import { matchWakePhrase, WAKE_WORDS } from "./wakeMatch.js";

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function useTypewriter(text) {
  const [count, setCount] = useState(0);
  const previous = useRef("");
  useEffect(() => {
    const old = previous.current;
    previous.current = text;
    if (reducedMotion()) { setCount(text.length); return undefined; }
    let same = 0;
    while (same < old.length && same < text.length && old[same] === text[same]) same++;
    setCount((current) => Math.min(current, same));
    const timer = setInterval(() => setCount((current) => {
      if (current >= text.length) { clearInterval(timer); return current; }
      return Math.min(text.length, current + Math.max(1, Math.ceil((text.length - current) / 10)));
    }), 24);
    return () => clearInterval(timer);
  }, [text]);
  return text.slice(0, count);
}

export default function WakeTranscript({ micOn, listening, pending, liveText, finalText, attempted, message }) {
  const text = liveText || finalText || "";
  const typed = useTypewriter(text);
  const isFinal = !liveText && Boolean(finalText);
  const { targetHits, wordHits, matched, total } = matchWakePhrase(text);
  let state = "off";
  let status = "Mic off";
  if (micOn && liveText) { state = "live"; status = "Live"; }
  else if (micOn && isFinal) { state = "missed"; status = `Not matched · ${matched}/${total} words`; }
  else if (micOn && attempted) { state = "missed"; status = "Didn’t catch that"; }
  else if (micOn && pending) { state = "hearing"; status = "Hearing you…"; }
  else if (micOn) { state = listening ? "listening" : "starting"; status = listening ? "Listening" : "Starting…"; }
  const hint = state === "off" ? "Turn on the microphone, then say the phrase. Your words will appear here." : state === "missed" && !text ? "I heard speech but couldn’t make out the words. Try again a little slower." : "Say the wake phrase. Your words will appear here.";
  let wordIndex = 0;
  return (
    <section className="wake-transcript" data-state={state} aria-label="Wake phrase check">
      <header className="wake-transcript-head"><span><AudioLines size={14} aria-hidden="true" /> What Aurora heard</span><em><i aria-hidden="true" />{status}</em></header>
      <p className="wake-target" aria-label={`Wake phrase: ${WAKE_WORDS.join(" ")}`}>{WAKE_WORDS.map((word, index) => <span key={`${word}-${index}`} data-hit={text ? targetHits[index] : undefined} data-final={isFinal}>{word}</span>)}</p>
      <div className="wake-heard" aria-live="polite"><span className="wake-heard-label">Detected words</span><p>{typed ? typed.split(/(\s+)/).map((part, index) => {
        if (/^\s+$/.test(part) || !part) return part;
        const hit = wordHits[wordIndex++];
        return <span key={index} data-hit={hit} data-final={isFinal}>{part}</span>;
      }) : pending ? <span className="wake-bars"><b /><b /><b /><b /></span> : <span className="wake-hint">{hint}</span>}</p></div>
      <p className="visually-hidden" role="status" aria-live="polite">{isFinal || attempted ? message : ""}</p>
    </section>
  );
}
