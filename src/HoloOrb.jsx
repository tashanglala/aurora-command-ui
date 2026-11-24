// AURORA holographic AI core: Modern JARVIS Arc Reactor / Holographic AI sphere
// Features:
// - True 3D perspective-projected rotating wireframe sphere (depth-shaded latitude & longitude energy meridians)
// - Organic harmonic plasma fluid / voice-reactive energy singularity in center
// - 3D inclined gyro gimbal rings with orbital photons and comet tails
// - Concentric acoustic soundwave resonance pulses radiating outward when speaking / listening
// - Luminous volumetric bloom, specular glass lens highlight, and precision optical reticle
import React, { useEffect, useRef } from "react";
import { observeCanvas } from "./observeCanvas.js";

const TAU = Math.PI * 2;
const STEPS = 44;
const CIRCLE = Array.from({ length: STEPS + 1 }, (_, i) => {
  const angle = (i / STEPS) * TAU;
  return [Math.cos(angle), Math.sin(angle)];
});
const LATITUDES = [-1.05, -0.55, 0, 0.55, 1.05].map((phi) => {
  const radius = Math.cos(phi), y = Math.sin(phi);
  return CIRCLE.map(([cos, sin]) => [radius * cos, y, radius * sin]);
});
const MERIDIANS = Array.from({ length: 8 }, (_, index) => {
  const theta = (index / 8) * Math.PI;
  const cos = Math.cos(theta), sin = Math.sin(theta);
  return CIRCLE.map(([radius, y]) => [radius * cos, y, radius * sin]);
});

// Quantum particle constructor for ambient floating energy sparks
function createSparkPool(count) {
  return Array.from({ length: count }, () => ({
    theta: Math.random() * TAU,
    phi: (Math.random() - 0.5) * Math.PI,
    r: 0.35 + Math.random() * 0.95,
    speedTheta: (0.15 + Math.random() * 0.35) * (Math.random() < 0.5 ? -1 : 1),
    speedPhi: (0.1 + Math.random() * 0.25) * (Math.random() < 0.5 ? -1 : 1),
    size: 1.2 + Math.random() * 1.8,
    pulseSpeed: 1.5 + Math.random() * 3,
    phase: Math.random() * TAU,
  }));
}

export function createHoloOrbRenderer(ctx) {
  const sparks = createSparkPool(48);

  // Dynamic wave ripples that expand when speaking / listening
  const ripples = [
    { r: 0, speed: 0.85, maxR: 1.8, alpha: 0 },
    { r: 0.35, speed: 0.75, maxR: 1.8, alpha: 0 },
    { r: 0.7, speed: 0.65, maxR: 1.8, alpha: 0 },
  ];

  const st = { spread: 1, power: 1 };
  const point = { sx: 0, sy: 0, z: 0, k: 0 };

  return function render({ width, height, time: t, dt, still, phase: p = "sleep", control, clear = true }) {
    // Reactivity factors based on AI assistant phase
    const isSpeaking = p === "speaking";
    const isListening = p === "listening";
    const isAwake = p === "awake" || isSpeaking || isListening;

    const speedBoost = isSpeaking ? 2.6 : isListening ? 1.6 : isAwake ? 1.0 : 0.6;
    const glowBoost = isSpeaking ? 1.4 : isListening ? 1.2 : 0.9;

    // Smooth interpolation for control spread / power (e.g. from hand gesture)
    const targetSpread = control?.spread ?? 1;
    const targetPower = control?.power ?? (isAwake ? 1 : 0.75);
    const easing = still ? 1 : Math.min(1, dt * 6);
    st.spread += (targetSpread - st.spread) * easing;
    st.power += (targetPower - st.power) * easing;

    const cx = width / 2;
    const cy = height / 2;
    const minDim = Math.min(width, height);
    const baseR = (minDim / 2) * 0.95;

    // Base radius of central holographic sphere core
    const sphereR = baseR * 0.34 * st.spread;

    if (clear) ctx.clearRect(0, 0, width, height);

    // --- 1. DEEP VOLUMETRIC ATMOSPHERIC BLOOM ---
    ctx.globalCompositeOperation = "lighter";
    const atmosphericGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, sphereR * 2.3);
    atmosphericGlow.addColorStop(0, `rgba(45, 180, 255, ${0.32 * glowBoost * st.power})`);
    atmosphericGlow.addColorStop(0.35, `rgba(18, 95, 240, ${0.18 * glowBoost * st.power})`);
    atmosphericGlow.addColorStop(0.7, `rgba(6, 40, 160, ${0.08 * glowBoost * st.power})`);
    atmosphericGlow.addColorStop(1, "rgba(0, 10, 80, 0)");
    ctx.fillStyle = atmosphericGlow;
    ctx.beginPath();
    ctx.arc(cx, cy, sphereR * 2.3, 0, TAU);
    ctx.fill();

    // --- 2. ACOUSTIC SHOCKWAVE RESONANCE PULSES (Voice / Listener ripples) ---
    for (const rip of ripples) {
      rip.r += dt * rip.speed * (isSpeaking ? 1.4 : isListening ? 1.1 : 0.7);
      if (rip.r > rip.maxR) {
        rip.r = 0.05;
      }
      const prog = rip.r / rip.maxR;
      const alpha = Math.sin(prog * Math.PI) * (isSpeaking ? 0.4 : isListening ? 0.25 : 0.1) * glowBoost;
      const currentR = sphereR * (0.8 + rip.r);

      ctx.strokeStyle = `rgba(110, 235, 255, ${alpha})`;
      ctx.lineWidth = Math.max(1, (1.8 - prog * 0.8) * (minDim / 400));
      ctx.beginPath();
      ctx.arc(cx, cy, currentR, 0, TAU);
      ctx.stroke();
    }

    // --- 3. 3D ROTATING HOLOGRAPHIC SPHERE (Latitude & Longitude meridians) ---
    // 3D Rotation angles:
    const pitch = 0.32 + Math.sin(t * 0.45) * 0.06;
    const yaw = t * 0.4 * speedBoost;
    const cosP = Math.cos(pitch), sinP = Math.sin(pitch);
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);

    // Project 3D point (x, y, z) on unit sphere to 2D screen with perspective
    const project = (x, y, z, radius) => {
      // Rotate Pitch (around X axis)
      const y1 = y * cosP - z * sinP;
      const z1 = y * sinP + z * cosP;
      // Rotate Yaw (around Y axis)
      const x2 = x * cosY + z1 * sinY;
      const z2 = -x * sinY + z1 * cosY;
      const y2 = y1;

      // Perspective depth (camera dist = 3.0)
      const dist = 3.0;
      const k = dist / (dist - z2);
      point.sx = cx + x2 * radius * k;
      point.sy = cy + y2 * radius * k;
      point.z = z2;
      point.k = k;
      return point;
    };

    function drawSphereStrips(strips, backColor, frontColor) {
      for (const strip of strips) {
        const back = new Path2D();
        const front = new Path2D();
        let previous;
        for (const [x, y, z] of strip) {
          const { sx, sy, z: depth } = project(x, y, z, sphereR);
          const path = depth < 0 ? back : front;
          if (path === previous) path.lineTo(sx, sy);
          else path.moveTo(sx, sy);
          previous = path;
        }

        ctx.strokeStyle = backColor;
        ctx.lineWidth = 0.9;
        ctx.stroke(back);
        ctx.strokeStyle = frontColor;
        ctx.lineWidth = 1.35;
        ctx.stroke(front);
      }
    }

    drawSphereStrips(LATITUDES, `rgba(28, 90, 210, ${0.28 * glowBoost})`, `rgba(80, 230, 255, ${0.72 * glowBoost})`);
    drawSphereStrips(MERIDIANS, `rgba(28, 90, 210, ${0.26 * glowBoost})`, `rgba(90, 235, 255, ${0.72 * glowBoost})`);

    // --- 4. 3D INCLINED GYRO GIMBAL RINGS (Iron Man Arc Reactor holographic rings) ---
    const gimbalRings = [
      { r: sphereR * 1.16, tiltP: 0.95, tiltR: 0.35, speed: 0.75 * speedBoost, color: "88,235,255" },
      { r: sphereR * 1.32, tiltP: -0.85, tiltR: -0.45, speed: -0.55 * speedBoost, color: "55,200,255" },
      { r: sphereR * 1.5, tiltP: 0.35, tiltR: 1.1, speed: 0.4 * speedBoost, color: "110,245,255" },
    ];

    gimbalRings.forEach((ring, ringIdx) => {
      const ringAngle = t * ring.speed;
      const cosRP = Math.cos(ring.tiltP), sinRP = Math.sin(ring.tiltP);
      const cosRR = Math.cos(ring.tiltR), sinRR = Math.sin(ring.tiltR);
      const steps = 54;

      // Project a circle tilted at (tiltP, tiltR) in 3D
      const getRingPt = (a) => {
        const rx0 = Math.cos(a) * ring.r;
        const ry0 = 0;
        const rz0 = Math.sin(a) * ring.r;
        // Apply tilt
        const y1 = ry0 * cosRP - rz0 * sinRP;
        const z1 = ry0 * sinRP + rz0 * cosRP;
        const x2 = rx0 * cosRR - y1 * sinRR;
        const y2 = rx0 * sinRR + y1 * cosRR;
        return {
          sx: cx + x2,
          sy: cy + y2,
          z: z1,
        };
      };

      // Draw ring path in 2 depth passes
      for (let pass = 0; pass < 2; pass++) {
        ctx.beginPath();
        let started = false;
        for (let i = 0; i <= steps; i++) {
          const a = (i / steps) * TAU + ringAngle;
          const pt = getRingPt(a);
          const isFront = pt.z >= 0;
          if ((pass === 1 && isFront) || (pass === 0 && !isFront)) {
            if (!started) { ctx.moveTo(pt.sx, pt.sy); started = true; }
            else { ctx.lineTo(pt.sx, pt.sy); }
          } else {
            started = false;
          }
        }
        if (pass === 0) {
          ctx.strokeStyle = `rgba(${ring.color}, ${0.16 * glowBoost})`;
          ctx.lineWidth = 0.9;
        } else {
          ctx.strokeStyle = `rgba(${ring.color}, ${0.55 * glowBoost})`;
          ctx.lineWidth = 1.4;
        }
        ctx.stroke();
      }

      // Draw 2 orbiting energy photon beads with fading tails along the ring
      const beads = 2;
      for (let b = 0; b < beads; b++) {
        const beadAngle = ringAngle + (b / beads) * TAU + ringIdx * 0.7;
        // Draw trailing comet dots
        for (let tail = 4; tail >= 0; tail--) {
          const tailA = beadAngle - tail * 0.04 * Math.sign(ring.speed);
          const pt = getRingPt(tailA);
          const tailAlpha = (1 - tail / 5) * (pt.z >= 0 ? 0.95 : 0.35) * glowBoost;
          const rSize = tail === 0 ? 2.8 : 1.6 - tail * 0.25;

          ctx.fillStyle = tail === 0 ? "#ffffff" : `rgba(${ring.color}, ${tailAlpha})`;
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, Math.max(1, rSize), 0, TAU);
          ctx.fill();

          if (tail === 0 && pt.z >= 0) {
            ctx.fillStyle = `rgba(${ring.color}, 0.25)`;
            ctx.beginPath();
            ctx.arc(pt.sx, pt.sy, 7, 0, TAU);
            ctx.fill();
          }
        }
      }
    });

    // --- 5. DYNAMIC HARMONIC PLASMA CORE & SINGULARITY ---
    // Multi-frequency harmonic fluid wave
    const coreBaseR = sphereR * 0.58 * (1 + (isSpeaking ? 0.08 * Math.sin(t * 11) : isListening ? 0.04 * Math.sin(t * 6) : 0.02 * Math.sin(t * 2)));
    const wavePoints = 64;

    ctx.beginPath();
    for (let i = 0; i <= wavePoints; i++) {
      const a = (i / wavePoints) * TAU;
      // Harmonic synthesis: voice modulation effect
      const w1 = Math.sin(3 * a + t * 4.2 * speedBoost) * (isSpeaking ? 7.5 : isListening ? 4.2 : 2.2);
      const w2 = Math.cos(5 * a - t * 3.5 * speedBoost) * (isSpeaking ? 5.2 : isListening ? 3.0 : 1.5);
      const w3 = Math.sin(7 * a + t * 6.8 * speedBoost) * (isSpeaking ? 3.4 : 1.0);
      const rCurrent = coreBaseR + w1 + w2 + w3;
      const px = cx + Math.cos(a) * rCurrent;
      const py = cy + Math.sin(a) * rCurrent;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();

    // Radiant multi-stop core plasma gradient
    const plasmaGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreBaseR * 1.15);
    plasmaGrad.addColorStop(0, "rgba(255, 255, 255, 0.98)");
    plasmaGrad.addColorStop(0.2, `rgba(180, 245, 255, ${0.92 * glowBoost})`);
    plasmaGrad.addColorStop(0.48, `rgba(45, 185, 255, ${0.75 * glowBoost})`);
    plasmaGrad.addColorStop(0.78, `rgba(16, 80, 240, ${0.42 * glowBoost})`);
    plasmaGrad.addColorStop(1, "rgba(0, 30, 160, 0)");
    ctx.fillStyle = plasmaGrad;
    ctx.fill();

    // Neon plasma border glow
    ctx.strokeStyle = `rgba(175, 245, 255, ${0.85 * glowBoost})`;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Inner white-hot optical singularity
    const singR = coreBaseR * 0.28 * (isSpeaking ? 1.25 + 0.15 * Math.sin(t * 14) : 1);
    const singGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, singR * 1.4);
    singGrad.addColorStop(0, "#ffffff");
    singGrad.addColorStop(0.45, "rgba(230, 255, 255, 0.95)");
    singGrad.addColorStop(1, "rgba(80, 215, 255, 0)");
    ctx.fillStyle = singGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, singR * 1.4, 0, TAU);
    ctx.fill();

    // --- 6. FLOATING QUANTUM SPARKS (Ambient Data Particles) ---
    sparks.forEach((sp) => {
      sp.theta += dt * sp.speedTheta * speedBoost;
      sp.phi += dt * sp.speedPhi * speedBoost;

      const x = Math.cos(sp.phi) * Math.cos(sp.theta);
      const y = Math.sin(sp.phi);
      const z = Math.cos(sp.phi) * Math.sin(sp.theta);
      const p3 = project(x, y, z, sphereR * sp.r);

      const flicker = 0.5 + 0.5 * Math.sin(t * sp.pulseSpeed + sp.phase);
      const sparkAlpha = (p3.z >= 0 ? 0.9 : 0.28) * flicker * glowBoost;
      const sSize = sp.size * (0.8 + p3.k * 0.2);

      ctx.fillStyle = p3.z >= 0 ? `rgba(200, 250, 255, ${sparkAlpha})` : `rgba(40, 120, 255, ${sparkAlpha})`;
      ctx.beginPath();
      ctx.arc(p3.sx, p3.sy, Math.max(0.8, sSize), 0, TAU);
      ctx.fill();
    });

    // --- 7. HOLOGRAPHIC GLASS RIM & SPECULAR LENS HIGHLIGHT ---
    // Outer glass sphere edge ring
    ctx.strokeStyle = `rgba(110, 225, 255, ${0.45 * glowBoost})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, sphereR, 0, TAU);
    ctx.stroke();

    // Upper-left curved specular glass highlight (clean curved reflection arc)
    ctx.strokeStyle = "rgba(255, 255, 255, 0.65)";
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(cx, cy, sphereR * 0.94, Math.PI * 1.08, Math.PI * 1.46);
    ctx.stroke();

    // Subtle lower-right secondary counter-reflection
    ctx.strokeStyle = "rgba(100, 220, 255, 0.3)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, sphereR * 0.95, Math.PI * 0.12, Math.PI * 0.38);
    ctx.stroke();

    // --- 8. PRECISION SCI-FI OPTICAL RETICLE ---
    // Pinpoint center HUD reticle with 1px crosshair arms
    const retR = 5;
    const armLen = sphereR * 0.35;
    ctx.strokeStyle = `rgba(160, 240, 255, ${0.65 * glowBoost})`;
    ctx.lineWidth = 1;

    // Center crosshair with aperture gap
    ctx.beginPath();
    // Horizontal
    ctx.moveTo(cx - armLen, cy); ctx.lineTo(cx - retR, cy);
    ctx.moveTo(cx + retR, cy); ctx.lineTo(cx + armLen, cy);
    // Vertical
    ctx.moveTo(cx, cy - armLen); ctx.lineTo(cx, cy - retR);
    ctx.moveTo(cx, cy + retR); ctx.lineTo(cx, cy + armLen);
    ctx.stroke();

    // Center optical aperture ring & micro-dot
    ctx.beginPath();
    ctx.arc(cx, cy, retR, 0, TAU);
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(cx, cy, 1.4, 0, TAU);
    ctx.fill();

    ctx.globalCompositeOperation = "source-over";
  };
}

export default function HoloOrb({ phase = "sleep", control }) {
  const canvasRef = useRef(null);
  const phaseRef = useRef(phase);
  const animationRef = useRef(null);
  phaseRef.current = phase;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!ctx) return;

    const render = createHoloOrbRenderer(ctx);
    const animation = observeCanvas(canvas, ctx, (frame) => render({ ...frame, phase: phaseRef.current, control: control?.current }));
    animationRef.current = animation;
    return () => {
      animationRef.current = null;
      animation.dispose();
    };
  }, [control]);

  useEffect(() => { animationRef.current?.invalidate(); }, [phase]);

  return <canvas ref={canvasRef} className="holo-canvas" aria-hidden="true" />;
}
