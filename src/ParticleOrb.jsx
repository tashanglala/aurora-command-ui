import React, { useEffect, useRef } from "react";
import { createHoloOrbRenderer } from "./HoloOrb.jsx";
import { createJarvisRingsRenderer } from "./JarvisRings.jsx";
import { observeCanvas } from "./observeCanvas.js";
import { drawAssemblyCharge, drawScatterWave } from "./orbProjection.js";

const TAU = Math.PI * 2;
const ASSEMBLE_TIME = 1.38;
const AFTERGLOW_TIME = 1.49;
const TRACK_END = .76;
const STREAM_SPACING = TAU / 5;
const SHELL_COUNT = 1040;
const CORE_COUNT = 170;
const DIAL_COUNT = 290;
const PARTICLE_COUNT = SHELL_COUNT + CORE_COUNT + DIAL_COUNT + 370;
const TONES = [
  "#3b8aa467", "#369cce8c", "#50bdeeb1", "#62ddffd4", "#87ecffe8", "#b6f5ffef", "#e9faff",
];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const mix = (a, b, factor) => a + (b - a) * factor;
const ease = (n) => n * n * (3 - 2 * n);
const easeBetween = (elapsed, start, end) => ease(clamp((elapsed - start) / (end - start), 0, 1));

function makeParticles() {
  let seed = 69151;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return Array.from({ length: PARTICLE_COUNT }, (_, index) => {
    const layer = index < SHELL_COUNT ? "shell" : index < SHELL_COUNT + CORE_COUNT ? "core"
      : index < SHELL_COUNT + CORE_COUNT + DIAL_COUNT ? "dial" : "dust";
    const fieldX = random();
    const lane = index % 3;
    const fieldY = index % 5 < 2
      ? clamp(.17 + lane * .30 + Math.sin(fieldX * 5.5 + lane * .78) * .085 + (random() - .5) * .21, 0, 1)
      : random();
    const azimuth = random() * TAU;
    const azimuthX = Math.cos(azimuth), azimuthY = Math.sin(azimuth);
    const band = index % 21;
    const y = layer === "shell" && index % 4 !== 0 ? clamp((band - 10) * .091 + (random() - .5) * .036, -.99, .99) : random() * 2 - 1;
    const scale = layer === "shell" ? .975 + random() * .06 : .05 + random() * .42;
    const ring = Math.sqrt(1 - y * y) * scale;
    const sparkle = random();
    const dial = layer === "dial", core = layer === "core";
    const intakeEnd = .405 + random() * .17 + (dial ? .055 : 0);
    return {
      layer, fieldX, fieldY, azimuthX, azimuthY,
      x: azimuthX * ring, y: y * scale, z: azimuthY * ring,
      driftX: azimuthX * (8 + random() * 17),
      driftY: azimuthY * (5 + random() * 11),
      orbit: 1.075 + lane * .153 + random() * .038,
      intakeStart: random() * .125 + (dial ? .041 : 0),
      intakeEnd,
      seatStart: intakeEnd + (dial ? .06 : .026),
      seatEnd: (core ? .88 : dial ? 1.19 : 1.03) + random() * .17,
      throat: (core ? .085 : dial ? .40 : .20) + random() * (core ? .18 : .19),
      kick: .8 + 1.74 * random(), twist: .25 + random() * .87,
      size: sparkle > .97 ? 1.85 : sparkle > .77 ? 1.21 : .64 + random() * .34,
      tone: sparkle > .98 ? 4 : sparkle > .77 ? 2 : sparkle > .34 ? 1 : 0,
      tracer: sparkle > .79,
      drawX: null, drawY: null, fromX: 0, fromY: 0, fromAngle: 0, fromRadius: 0,
      intakeAngle: 0, seatAngle: null, releaseAt: 0, peelX: 0, peelY: 0, vx: 0, vy: 0,
    };
  });
}

function getFocusBounds(canvas, target) {
  const view = canvas.getBoundingClientRect();
  const region = target?.getBoundingClientRect();
  if (!region?.width || !region.height) return { x: 0, y: 0, width: view.width, height: view.height * .64 };
  return { x: region.left - view.left, y: region.top - view.top, width: region.width, height: region.height };
}

function storeOrigins(particles, { x, y, width, height, radius, direction }) {
  for (const particle of particles) {
    particle.fromX = particle.drawX ?? particle.fieldX * width;
    particle.fromY = particle.drawY ?? particle.fieldY * height;
    const dx = particle.fromX - x, dy = particle.fromY - y;
    const length = Math.hypot(dx, dy);
    particle.fromAngle = Math.atan2(dy, dx);
    particle.fromRadius = length;
    particle.seatAngle = null;
    particle.intakeAngle = Math.round(particle.fromAngle / STREAM_SPACING) * STREAM_SPACING
      + 1.7 + clamp(length / (radius * 5), 0, 1) * .72 + particle.twist * .34;
    if (direction) {
      const ux = dx / (length || 1), uy = dy / (length || 1);
      const side = ux * direction.x + uy * direction.y;
      const speed = particle.kick * radius;
      const stagger = particle.layer === "core" ? .095 : particle.layer === "shell" ? .035 : 0;
      particle.releaseAt = .025 + stagger + (1 - side) * .048 + particle.twist * .043;
      particle.peelX = (-uy * .24 - ux * .065) * radius * particle.twist;
      particle.peelY = (ux * .24 - uy * .065) * radius * particle.twist;
      particle.vx = speed * (ux * .87 - uy * .46 + direction.x * .51);
      particle.vy = speed * (uy * .87 + ux * .46 + direction.y * .51);
    }
  }
}

function paintTrails(ctx, trails, alpha) {
  if (!trails.length || alpha <= 0) return;
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  for (let i = 0; i < trails.length; i += 6) {
    ctx.moveTo(trails[i], trails[i + 1]);
    ctx.quadraticCurveTo(trails[i + 2], trails[i + 3], trails[i + 4], trails[i + 5]);
  }
  ctx.strokeStyle = "#35bcff62";
  ctx.lineWidth = 2.1;
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i < trails.length; i += 6) {
    const x = trails[i + 4], y = trails[i + 5];
    ctx.moveTo(mix(trails[i + 2], x, .24), mix(trails[i + 3], y, .24));
    ctx.lineTo(x, y);
  }
  ctx.strokeStyle = "#bbf6ffe9";
  ctx.lineWidth = .75;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function paintOrbLayer(ctx, render, frame, x, y, diameter, opacity) {
  if (opacity <= .002) return;
  ctx.save();
  ctx.translate(x - diameter / 2, y - diameter / 2);
  ctx.globalAlpha = opacity;
  render({ ...frame, width: diameter, height: diameter, clear: false });
  ctx.restore();
}

export default function ParticleOrb({ control, focusRef, phase = "sleep", gesture }) {
  const canvasRef = useRef(null);
  const phaseRef = useRef(phase);
  const animationRef = useRef(null);
  phaseRef.current = phase;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const renderRings = createJarvisRingsRenderer(ctx);
    const renderCore = createHoloOrbRenderer(ctx);
    const particles = makeParticles();
    const bins = TONES.map(() => []);
    const trails = [];
    const layers = { core: 0, shell: 0, dial: 0 };
    const departing = { core: 0, shell: 0, dial: 0 };
    let focus, viewportWidth, viewportHeight;
    let x, y;
    let rotation = 0;
    let active = false;
    let changedAt = -Infinity;
    let burstId = control?.current?.burstId;
    let waveAt = -Infinity, waveX = 0, waveY = 0;
    let originX, originY;
    let scatter = false;
    let pendingPointer = null, pointer = null;
    let nextFieldFrame = 0;

    function invalidateBounds() {
      focus = null;
      animationRef.current?.invalidate();
    }

    function trackPointer(event) {
      if (event.pointerType === "mouse") pendingPointer = { x: event.clientX, y: event.clientY, at: performance.now() };
    }

    function frame({ width, height, dt, time, now, still }) {
      const resized = !focus || viewportWidth !== width || viewportHeight !== height;
      if (resized) {
        focus = getFocusBounds(canvas, focusRef?.current);
        viewportWidth = width;
        viewportHeight = height;
      }
      const input = control?.current;
      const forming = input?.mode === "orb";
      const isNewPinch = input?.burstId !== burstId && input?.mode === "pinched";
      burstId = input?.burstId;
      if (pendingPointer) {
        const bounds = canvas.getBoundingClientRect();
        pointer = { x: pendingPointer.x - bounds.left, y: pendingPointer.y - bounds.top, at: pendingPointer.at };
        pendingPointer = null;
      }
      const cursor = !still && pointer && now - pointer.at < 550 ? pointer : null;
      const resting = !forming && forming === active && !isNewPinch && time - changedAt >= AFTERGLOW_TIME && !cursor;
      if (!still && resting && !resized && now < nextFieldFrame) return;
      nextFieldFrame = resting ? now + 32 : 0;

      const radius = Math.min(focus.width * .301, focus.height * .296, 208);
      if (!(radius > 0)) return;
      const cx = focus.x + focus.width / 2, cy = focus.y + focus.height / 2;
      const moveX = Math.min(focus.width * .145, 99, Math.max(0, focus.width / 2 - radius * 1.53));
      const moveY = Math.min(focus.height * .12, 57, Math.max(0, focus.height / 2 - radius * 1.53));
      const handX = forming && !still && input.present ? clamp(input.x ?? .5, 0, 1) : .5;
      const handY = forming && !still && input.present ? clamp(input.y ?? .5, 0, 1) : .5;
      const follow = still || resized ? 1 : 1 - Math.exp(-dt * 9.5);
      x = mix(x ?? cx, cx + (handX - .5) * 2 * moveX, follow);
      y = mix(y ?? cy, cy + (handY - .5) * 2 * moveY, follow);

      if (forming !== active || isNewPinch) {
        changedAt = time;
        active = forming;
        scatter = !active && isNewPinch && !still;
        const pinchX = cx + (clamp(input?.px ?? .5, 0, 1) - .5) * 2 * moveX;
        const pinchY = cy + (clamp(input?.py ?? .5, 0, 1) - .5) * 2 * moveY;
        originX = scatter ? mix(x, pinchX, .24) : x;
        originY = scatter ? mix(y, pinchY, .24) : y;
        const dx = pinchX - x, dy = pinchY - y;
        const distance = Math.hypot(dx, dy);
        const direction = scatter ? (distance > 2 ? { x: dx / distance, y: dy / distance } : { x: .79, y: -.61 }) : null;
        storeOrigins(particles, { x: originX, y: originY, width, height, radius, direction });
        Object.assign(departing, layers);
        if (scatter) {
          waveAt = time + .14;
          waveX = originX;
          waveY = originY;
        } else if (active) waveAt = -Infinity;
      }

      const age = time - changedAt;
      const assembly = active && age < ASSEMBLE_TIME && !still;
      const releasing = !active && age < (scatter ? AFTERGLOW_TIME : TRACK_END) && !still;
      const release = releasing ? easeBetween(age, scatter ? .29 : 0, scatter ? AFTERGLOW_TIME : TRACK_END) : 1;
      if (active) {
        layers.core = still ? 1 : easeBetween(age, .07, .52);
        layers.shell = still ? 1 : easeBetween(age, .52, 1.1);
        layers.dial = still ? 1 : easeBetween(age, .79, ASSEMBLE_TIME);
      } else {
        layers.core = releasing ? departing.core * (1 - easeBetween(age, scatter ? .13 : 0, scatter ? .45 : .46)) : 0;
        layers.shell = releasing ? departing.shell * (1 - easeBetween(age, scatter ? .068 : 0, scatter ? .35 : .56)) : 0;
        layers.dial = releasing ? departing.dial * (1 - easeBetween(age, 0, scatter ? .27 : .65)) : 0;
      }

      rotation += dt * (phaseRef.current === "listening" ? .43 : .30);
      const cos = Math.cos(rotation), sin = Math.sin(rotation);
      const driftX = Math.sin(time * .27), driftY = Math.cos(time * .22);
      const dialCos = Math.cos(rotation * -.57), dialSin = Math.sin(rotation * -.57);
      for (const bin of bins) bin.length = 0;
      trails.length = 0;

      for (const particle of particles) {
        const fieldX = particle.fieldX * width + particle.driftX * driftX;
        const fieldY = particle.fieldY * height + particle.driftY * driftY;
        let drawX = fieldX;
        let drawY = fieldY;
        let depth = 0;
        let progress = 0;
        let tone = particle.tone;
        const partOfOrb = particle.layer !== "dust";

        if (active && partOfOrb) {
          // A tilted 3D surface stays visible underneath the concentric instrument tracks.
          const screenX = particle.x * cos - particle.z * sin;
          const forward = particle.x * sin + particle.z * cos;
          const tiltedY = particle.y * .965 - forward * .262;
          depth = particle.y * .262 + forward * .965;
          const perspective = 1 / (1 - depth * .14);
          const coreScale = .53 * radius * perspective;
          const targetX = particle.layer === "dial"
            ? particle.orbit * radius * (particle.azimuthX * dialCos - particle.azimuthY * dialSin)
            : (screenX * .976 + tiltedY * .218) * coreScale;
          const targetY = particle.layer === "dial"
            ? particle.orbit * radius * (particle.azimuthY * dialCos + particle.azimuthX * dialSin)
            : (tiltedY * .976 - screenX * .218) * coreScale;
          let heat = 0;
          if (assembly && age < particle.seatEnd) {
            const drawIn = easeBetween(age, particle.intakeStart, particle.intakeEnd);
            const seat = easeBetween(age, particle.seatStart, particle.seatEnd);
            const throat = particle.throat * radius;
            const start = particle.intakeAngle;
            let bearing, distance;
            if (age < particle.seatStart) {
              bearing = mix(particle.fromAngle, start, drawIn);
              distance = mix(particle.fromRadius, throat, drawIn);
            } else {
              const target = Math.atan2(targetY, targetX);
              const previous = particle.seatAngle;
              particle.seatAngle = previous === null
                ? start + (target - start + TAU * 2) % TAU
                : target + Math.round((previous - target) / TAU) * TAU;
              bearing = mix(start, particle.seatAngle, seat) + Math.sin(Math.PI * seat) * .31 * particle.twist;
              distance = mix(throat, Math.hypot(targetX, targetY), seat);
            }
            drawX = mix(originX, x, drawIn) + Math.cos(bearing) * distance;
            drawY = mix(originY, y, drawIn) + Math.sin(bearing) * distance;
            progress = .61 * drawIn + .39 * seat;
            heat = easeBetween(drawIn, .20, .88) * (1 - seat) * .87;
          } else {
            drawX = x + targetX;
            drawY = y + targetY;
            progress = 1;
          }
          const intensity = particle.layer === "core" ? 6 : particle.layer === "dial" ? 4 : clamp(Math.round(3.7 + depth * 2.35 + particle.tone * .35), 1, 6);
          tone = Math.round(mix(tone, intensity, Math.max(ease(progress), heat)));
        } else if (releasing && partOfOrb) {
          let offsetX = 0, offsetY = 0;
          if (scatter) {
            const peel = easeBetween(age, 0, particle.releaseAt);
            const ejected = Math.max(0, age - particle.releaseAt);
            const kick = 1 - Math.exp(-ejected * 6.4);
            offsetX = particle.peelX * peel + particle.vx * kick;
            offsetY = particle.peelY * peel + particle.vy * kick;
            const burn = easeBetween(age, 0, .07) * (1 - easeBetween(ejected, .06, .95));
            tone = Math.round(mix(tone, particle.tracer ? 6 : 5, burn));
          }
          drawX = mix(particle.fromX + offsetX, fieldX, release);
          drawY = mix(particle.fromY + offsetY, fieldY, release);
        }

        if (cursor && !active && !releasing) {
          const dx = drawX - cursor.x, dy = drawY - cursor.y;
          const distance = Math.hypot(dx, dy);
          if (distance > 0 && distance < 94) {
            const lift = (1 - distance / 94) * (1 - (now - cursor.at) / 550) * 11;
            drawX += dx / distance * lift;
            drawY += dy / distance * lift;
          }
        }

        if (!resized && particle.tracer && particle.drawX !== null && ((progress > 0 && progress < 1) || (releasing && scatter && release < .87))) {
          const dx = drawX - particle.drawX, dy = drawY - particle.drawY;
          const movement = dx * dx + dy * dy;
          if (movement > 1) {
            const length = Math.min(2.4, 54 / Math.sqrt(movement));
            const tailX = drawX - dx * length, tailY = drawY - dy * length;
            const bend = Math.min(.27, length * .14);
            trails.push(tailX, tailY, mix(tailX, drawX, .46) - dy * bend, mix(tailY, drawY, .46) + dx * bend, drawX, drawY);
          }
        }

        particle.drawX = drawX;
        particle.drawY = drawY;
        const visibility = active && partOfOrb ? 1 - .78 * layers.dial : 1;
        const size = visibility * particle.size * (1 + progress * (.15 + depth * .22 + (particle.layer === "core" ? .34 : 0)));
        bins[tone].push(drawX, drawY, size);
      }

      ctx.clearRect(0, 0, width, height);
      if (assembly) {
        const intake = easeBetween(age, .03, .45) * (1 - easeBetween(age, .48, .94));
        if (intake > .002) drawAssemblyCharge(ctx, x, y, radius, intake, rotation);
      }
      const orbDiameter = radius * 3.12;
      const currentPhase = phaseRef.current;
      const orbFrame = { time, dt, still, phase: currentPhase === "sleep" ? "awake" : currentPhase };
      paintOrbLayer(ctx, renderRings, orbFrame, x, y, orbDiameter * (.84 + layers.dial * .16), layers.dial);
      paintOrbLayer(ctx, renderCore, orbFrame, x, y, orbDiameter * (.36 + layers.shell * .64), layers.core);
      const waveAge = time - waveAt;
      if (waveAge >= 0 && waveAge < .65 && !still) drawScatterWave(ctx, waveX, waveY, radius, waveAge);
      ctx.globalCompositeOperation = "lighter";
      paintTrails(ctx, trails, scatter && !active ? .89 * (1 - release) : .78);
      for (let index = 0; index < bins.length; index += 1) {
        ctx.fillStyle = TONES[index];
        const bin = bins[index];
        for (let offset = 0; offset < bin.length; offset += 3) {
          const size = bin[offset + 2];
          ctx.fillRect(bin[offset] - size / 2, bin[offset + 1] - size / 2, size, size);
        }
      }
      ctx.globalCompositeOperation = "source-over";
    }

    const animation = observeCanvas(canvas, ctx, frame, { maxDpr: 1.5 });
    animationRef.current = animation;
    const focusObserver = new ResizeObserver(invalidateBounds);
    if (focusRef?.current) focusObserver.observe(focusRef.current);
    window.addEventListener("pointermove", trackPointer, { passive: true });
    return () => {
      animationRef.current = null;
      animation.dispose();
      focusObserver.disconnect();
      window.removeEventListener("pointermove", trackPointer);
    };
  }, [control, focusRef]);

  useEffect(() => { animationRef.current?.invalidate(); }, [phase, gesture]);

  return <canvas ref={canvasRef} className="standby-particle-field" aria-hidden="true" />;
}
