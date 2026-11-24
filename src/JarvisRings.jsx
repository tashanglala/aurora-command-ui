// AURORA HUD telemetry rings: Precision Iron Man JARVIS concentric telemetry system
// Features:
// - Dynamic radial audio frequency spectrum / voice equalizer dancing to AI voice
// - Segmented sci-fi reactor brackets and counter-rotating calibrated guide rings
// - Precision 180-tick degree dial with micro-calipers and cardinal coordinates
// - Sweeping holographic conic radar scanner with phosphorescent fade
// - Orbiting telemetry satellite nodes gliding along circular tracks with glowing tails
import React, { useEffect, useRef } from "react";
import { observeCanvas } from "./observeCanvas.js";

const TAU = Math.PI * 2;

function makeCompassPaths() {
  const ticks = [new Path2D(), new Path2D(), new Path2D()];
  const nodes = new Path2D();
  const nodeRadius = 1.6 / 260;

  for (let i = 0; i < 180; i++) {
    const angle = (i / 180) * TAU;
    const x = Math.cos(angle), y = Math.sin(angle);
    const type = i % 15 === 0 ? 2 : i % 5 === 0 ? 1 : 0;
    const inner = [0.885, 0.87, 0.855][type];
    ticks[type].moveTo(x * inner, y * inner);
    ticks[type].lineTo(x * 0.91, y * 0.91);
    if (type === 2) {
      nodes.moveTo(x * 0.845 + nodeRadius, y * 0.845);
      nodes.arc(x * 0.845, y * 0.845, nodeRadius, 0, TAU);
    }
  }
  return { ticks, nodes };
}

export function createJarvisRingsRenderer(ctx) {
  const compass = makeCompassPaths();

  return function render({ time: t, width: w, height: h, phase: p = "idle", clear = true }) {
    const isSpeaking = p === "speaking";
    const isListening = p === "listening";
    const isAwake = p === "awake" || isSpeaking || isListening;

    const boost = isSpeaking ? 2.4 : isListening ? 1.6 : isAwake ? 1.0 : 0.65;
    const glow = isSpeaking ? 1.25 : isListening ? 1.0 : 0.75;

    const cx = w / 2;
    const cy = h / 2;
    const R = (Math.min(w, h) / 2) * 0.96;
    const u = R / 260; // normalized unit scale

    const C = (alpha) => `rgba(79, 227, 255, ${Math.min(1, alpha * glow)})`;
    const arc = (rRatio, a0, a1, lw, color) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lw * u;
      ctx.beginPath();
      ctx.arc(cx, cy, rRatio * R, a0, a1);
      ctx.stroke();
    };

    if (clear) ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = "lighter";

    // --- 1. CONIC RADAR SWEEP ---
    if (ctx.createConicGradient) {
      const sweepAngle = t * 0.95 * boost;
      const g = ctx.createConicGradient(sweepAngle, cx, cy);
      g.addColorStop(0, C(0.24));
      g.addColorStop(0.12, C(0.04));
      g.addColorStop(0.25, C(0));
      g.addColorStop(1, C(0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.92, 0, TAU);
      ctx.fill();
    }

    // --- 2. RADIAL VOICE FREQUENCY EQUALIZER (Voice Spectrum Analyzer) ---
    // Positioned just outside the holographic core sphere (0.47 * R to 0.60 * R)
    const eqCount = 64;
    const eqBaseR = R * 0.47;
    const eqRot = t * 0.08 * boost;
    const eqTips = new Path2D();
    const tipRadius = Math.max(1, 1.2 * u);
    ctx.strokeStyle = isSpeaking ? C(0.85) : isListening ? C(0.65) : C(0.35);
    ctx.lineWidth = 1.6 * u;
    ctx.beginPath();

    for (let i = 0; i < eqCount; i++) {
      const a = (i / eqCount) * TAU + eqRot;

      // Multi-frequency procedural voice synthesizer animation
      let hVal = 0;
      if (isSpeaking) {
        // Energetic speech frequencies
        const s1 = Math.sin(i * 1.45 + t * 14.0);
        const s2 = Math.cos(i * 0.82 - t * 9.5);
        const s3 = Math.sin(i * 3.14 + t * 18.0);
        hVal = (Math.abs(s1 * s2) * 0.7 + Math.abs(s3) * 0.3) * 26 * u;
      } else if (isListening) {
        // Acoustic sensitivity ripple
        const l1 = Math.sin(i * 1.1 + t * 6.5);
        hVal = (Math.abs(l1) * 0.75 + 0.25) * 14 * u;
      } else {
        // Calm idle harmonic breathing
        const id1 = Math.sin(i * 0.6 + t * 2.2);
        hVal = (Math.abs(id1) * 0.5 + 0.2) * 6 * u;
      }

      const barLen = Math.max(2 * u, hVal);
      const rOuter = eqBaseR + barLen;
      const cosA = Math.cos(a), sinA = Math.sin(a);
      const x1 = cx + cosA * rOuter;
      const y1 = cy + sinA * rOuter;

      ctx.moveTo(cx + cosA * eqBaseR, cy + sinA * eqBaseR);
      ctx.lineTo(x1, y1);
      eqTips.moveTo(x1 + tipRadius, y1);
      eqTips.arc(x1, y1, tipRadius, 0, TAU);
    }
    ctx.stroke();
    const tipAlpha = (isListening ? 0.7 : 0.4) * glow;
    ctx.fillStyle = isSpeaking ? "#ffffff" : `rgba(180, 245, 255, ${tipAlpha})`;
    ctx.fill(eqTips);

    // Base ring beneath the equalizer
    arc(0.465, 0, TAU, 1.0, C(0.28));

    // --- 3. INNER TELEMETRY TRACKS & MICRO-CALIPERS ---
    // Secondary hairline guide ring
    arc(0.62, 0, TAU, 1.0, C(0.2));

    // Precision segmented inner arc pairs (counter-rotating)
    const rotInner = -t * 0.2 * boost;
    [[0, 0.9], [1.8, 0.7], [3.6, 1.1], [5.2, 0.6]].forEach(([startA, len]) => {
      arc(0.62, startA + rotInner, startA + len + rotInner, 2.5, C(0.55));
    });

    // --- 4. HEAVY SCI-FI REACTOR BRACKETS ---
    // Heavy curved segmented shields
    const rotBrackets = t * 0.16 * boost;
    const brackets = [
      [0.0, 1.2],
      [2.1, 1.0],
      [4.2, 0.9],
    ];
    brackets.forEach(([startA, len]) => {
      arc(0.71, startA + rotBrackets, startA + len + rotBrackets, 5.0, C(0.7));
      // Companion outer accent line
      arc(0.73, startA + rotBrackets + 0.05, startA + len + rotBrackets - 0.05, 1.2, C(0.4));
    });

    // Continuous subtle track under brackets
    arc(0.71, 0, TAU, 0.8, C(0.14));

    // --- 5. DASHED CALIBRATION RING WITH ORBITAL CHEVRONS ---
    const rotDashed = -t * 24 * u * boost;
    ctx.setLineDash([5 * u, 9 * u]);
    ctx.lineDashOffset = rotDashed;
    arc(0.78, 0, TAU, 1.4, C(0.42));
    ctx.setLineDash([]);

    // 4 Precision tracking arrow chevrons along the dashed ring
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU - t * 0.14 * boost;
      const rMid = 0.78 * R;
      const cosA = Math.cos(a), sinA = Math.sin(a);
      const cosNorm = Math.cos(a + Math.PI / 2), sinNorm = Math.sin(a + Math.PI / 2);

      const tipX = cx + cosA * (rMid + 5 * u);
      const tipY = cy + sinA * (rMid + 5 * u);
      const b1X = cx + cosA * (rMid - 5 * u) + cosNorm * 4 * u;
      const b1Y = cy + sinA * (rMid - 5 * u) + sinNorm * 4 * u;
      const b2X = cx + cosA * (rMid - 5 * u) - cosNorm * 4 * u;
      const b2Y = cy + sinA * (rMid - 5 * u) - sinNorm * 4 * u;

      ctx.fillStyle = C(0.85);
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(b1X, b1Y);
      ctx.lineTo(b2X, b2Y);
      ctx.closePath();
      ctx.fill();
    }

    // --- 6. PRECISION COMPASS DIAL (180 Micro-Ticks) ---
    arc(0.87, 0, TAU, 1.0, C(0.24));
    arc(0.91, 0, TAU, 1.0, C(0.24));

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 0.02 * boost);
    ctx.scale(R, R);
    const tickAlphas = [0.2, 0.45, 0.85];
    compass.ticks.forEach((path, i) => {
      ctx.strokeStyle = C(tickAlphas[i]);
      ctx.lineWidth = (i === 2 ? 1.6 : 1) / 260;
      ctx.stroke(path);
    });
    ctx.fillStyle = C(0.95);
    ctx.fill(compass.nodes);
    ctx.restore();

    // --- 7. OUTER SATELLITE ORBIT & CARDINAL BRACKETS ---
    arc(0.96, 0, TAU, 0.9, C(0.18));

    // 2 Gliding sensor satellites with luminous trailing comet tails
    const satCount = 2;
    for (let s = 0; s < satCount; s++) {
      const satAngle = (s / satCount) * TAU + t * 0.35 * boost;
      const satR = 0.96 * R;

      // Fading motion tail
      for (let tail = 6; tail >= 0; tail--) {
        const tA = satAngle - tail * 0.035;
        const tailAlpha = (1 - tail / 7) * 0.85 * glow;
        ctx.fillStyle = tail === 0 ? "#ffffff" : C(tailAlpha);
        ctx.beginPath();
        ctx.arc(cx + Math.cos(tA) * satR, cy + Math.sin(tA) * satR, tail === 0 ? 3.0 * u : Math.max(1, (2.2 - tail * 0.28) * u), 0, TAU);
        ctx.fill();
      }

      // Diamond bracket around leading satellite node
      const cosSat = Math.cos(satAngle), sinSat = Math.sin(satAngle);
      const satX = cx + cosSat * satR, satY = cy + sinSat * satR;
      const dSize = 6 * u;
      ctx.strokeStyle = C(0.8);
      ctx.lineWidth = 1.0 * u;
      ctx.strokeRect(satX - dSize / 2, satY - dSize / 2, dSize, dSize);
    }

    // 4 Cardinal precision HUD reticles (North, South, East, West)
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      const cosA = Math.cos(a), sinA = Math.sin(a);
      const rInner = 0.935 * R;
      const rOuter = 0.985 * R;

      ctx.strokeStyle = C(0.75);
      ctx.lineWidth = 1.5 * u;
      ctx.beginPath();
      ctx.moveTo(cx + cosA * rInner, cy + sinA * rInner);
      ctx.lineTo(cx + cosA * rOuter, cy + sinA * rOuter);
      ctx.stroke();

      // Corner tick marks
      const normX = -sinA * 3 * u;
      const normY = cosA * 3 * u;
      ctx.beginPath();
      ctx.moveTo(cx + cosA * rOuter + normX, cy + sinA * rOuter + normY);
      ctx.lineTo(cx + cosA * rOuter - normX, cy + sinA * rOuter - normY);
      ctx.stroke();
    }

    ctx.globalCompositeOperation = "source-over";
  };
}

export default function JarvisRings({ phase = "idle" }) {
  const ref = useRef(null);
  const phaseRef = useRef(phase);
  const animationRef = useRef(null);
  phaseRef.current = phase;

  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!ctx) return;
    const render = createJarvisRingsRenderer(ctx);
    const animation = observeCanvas(cv, ctx, (frame) => render({ ...frame, phase: phaseRef.current }));
    animationRef.current = animation;
    return () => {
      animationRef.current = null;
      animation.dispose();
    };
  }, []);

  useEffect(() => { animationRef.current?.invalidate(); }, [phase]);

  return <canvas ref={ref} className="jv-rings" aria-hidden="true" />;
}
