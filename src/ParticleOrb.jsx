import React, { useEffect, useRef } from "react";
import { observeCanvas } from "./observeCanvas.js";
import { drawAssemblyCharge, drawScatterWave } from "./orbProjection.js";
import { SHAPES } from "./orbGesture.js";

/*
 * AURORA particle orb.
 *
 * Every particle lives in 3D and is pulled by springs toward a target. The target is either a
 * drifting spot in the background field or a point on the orb. The orb itself is four shapes
 * that the particles blend between, so a change of hand pose makes them physically flow from
 * one shape into the next:
 *
 *   open palm   -> sphere   (latitude / meridian lattice, core, three orbit rings)
 *   flat hand   -> disc     (spiral galaxy with concentric tracks)
 *   fist        -> core     (collapsed, dense, vibrating energy ball)
 *   one finger  -> ring     (arc-reactor torus facing you)
 *   pinch       -> scatter  (burst, then the particles drift back to the field)
 *
 * Tilt, roll, distance and finger spread of the hand also steer the orb continuously.
 * Without a camera, click the stage to form the orb, press 1-4 to change shape and
 * Shift+click to scatter it.
 */

const TAU = Math.PI * 2;
const SHELL = 3000, CORE = 420, RING = 1000, DUST = 900;
const N = SHELL + CORE + RING + DUST;
const RING_COUNT = 3;
const T_SHELL = 0, T_CORE = 1, T_RING = 2, T_DUST = 3;
const DISC_TRACKS = [.5, .72, .95, 1.18, 1.42, 1.66, 1.9];
const FOV = .15;

// Ring parameters for each shape: radius, tilt about x, tilt about z and angular speed.
const RING_SHAPE = [
  { r: [1.22, 1.40, 1.58], tx: [1.15, -.55, .12], tz: [0, .5, 0], w: [.9, -.6, .4] },
  { r: [1.10, 1.50, 1.95], tx: [0, 0, 0], tz: [0, 0, 0], w: [1.2, .8, .5] },
  { r: [.55, .72, .90], tx: [1.0, -.8, .3], tz: [.4, -.3, 1.2], w: [3.2, -2.6, 2.0] },
  { r: [1.46, 1.64, 1.82], tx: [1.5708, 1.5708, 1.5708], tz: [0, 0, 0], w: [.5, -.35, .25] },
];
const SHAPE_SCALE = [.92, .74, 1.15, .8];
const SHAPE_LABEL = ["SPHERE", "DISC", "CORE", "RING"];

const TONES = [
  "#2a6f9a55", "#2f86b680", "#3aa3d8a8", "#52c4f0cc", "#7fdcfae0", "#aeeeffee", "#dcf8fff5", "#ffffff",
];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const mix = (a, b, factor) => a + (b - a) * factor;
const ease = (n) => n * n * (3 - 2 * n);
const easeBetween = (value, start, end) => ease(clamp((value - start) / (end - start), 0, 1));

function makeRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function makeSystem() {
  const rnd = makeRandom(69151);
  const type = new Uint8Array(N);
  const ringId = new Uint8Array(N);
  const tgt = SHAPES.map(() => new Float32Array(N * 3));
  const ringAngle = new Float32Array(N), ringLift = new Float32Array(N);
  const homeX = new Float32Array(N), homeY = new Float32Array(N), homeZ = new Float32Array(N);
  const driftX = new Float32Array(N), driftY = new Float32Array(N), driftF = new Float32Array(N), driftP = new Float32Array(N);
  const delayIn = new Float32Array(N), delayOut = new Float32Array(N), rateIn = new Float32Array(N), rateOut = new Float32Array(N);
  const kOrb = new Float32Array(N), kField = new Float32Array(N), twist = new Float32Array(N);
  const size = new Float32Array(N), tone = new Uint8Array(N), tracer = new Uint8Array(N), seed = new Float32Array(N);

  const put = (shape, i, x, y, z) => { tgt[shape][i * 3] = x; tgt[shape][i * 3 + 1] = y; tgt[shape][i * 3 + 2] = z; };

  for (let i = 0; i < N; i += 1) {
    const t = i < SHELL ? T_SHELL : i < SHELL + CORE ? T_CORE : i < SHELL + CORE + RING ? T_RING : T_DUST;
    type[i] = t;
    seed[i] = rnd();

    if (t === T_SHELL) {
      // Sphere: a lattice of latitude lines and meridians plus a thin volumetric haze.
      const pick = rnd();
      let y, phi, rad;
      if (pick < .48) { y = (Math.floor(rnd() * 13) - 6) / 6.7; phi = rnd() * TAU; rad = 1 + (rnd() - .5) * .012; }
      else if (pick < .78) { y = rnd() * 2 - 1; phi = Math.floor(rnd() * 16) * TAU / 16 + (rnd() - .5) * .012; rad = 1 + (rnd() - .5) * .012; }
      else { y = rnd() * 2 - 1; phi = rnd() * TAU; rad = .9 + rnd() * .1; }
      const rr = Math.sqrt(1 - y * y);
      const dx = rr * Math.cos(phi), dy = y, dz = rr * Math.sin(phi);
      put(0, i, dx * rad, dy * rad, dz * rad);

      // Disc: spiral arms with a few crisp concentric tracks.
      let r, ang;
      if (rnd() < .33) { r = DISC_TRACKS[Math.floor(rnd() * DISC_TRACKS.length)] + (rnd() - .5) * .012; ang = rnd() * TAU; }
      else {
        r = .22 + 1.78 * Math.sqrt(rnd());
        ang = Math.floor(rnd() * 3) * TAU / 3 + 2.6 * Math.log(1 + 2.2 * r) + (rnd() - .5) * (.9 / (r + .35));
      }
      const thick = .02 + .16 * Math.exp(-r * 2.2);
      put(1, i, r * Math.cos(ang), (rnd() - .5) * thick * 2, r * Math.sin(ang));

      // Core: the same shell folded into a tight ball.
      const cr = .30 + rnd() * .14;
      put(2, i, dx * cr, dy * cr, dz * cr);

      // Ring: a torus standing in the screen plane, with tube lines.
      const u = rnd() < .35 ? Math.floor(rnd() * 40) * TAU / 40 : rnd() * TAU;
      const v = rnd() < .4 ? Math.floor(rnd() * 6) * TAU / 6 : rnd() * TAU;
      const major = 1 + .34 * Math.cos(v);
      put(3, i, major * Math.cos(u), major * Math.sin(u), .34 * Math.sin(v));
    } else if (t === T_CORE) {
      const y = rnd() * 2 - 1, phi = rnd() * TAU, rr = Math.sqrt(1 - y * y);
      const dx = rr * Math.cos(phi), dy = y, dz = rr * Math.sin(phi);
      let m = .06 + Math.pow(rnd(), .7) * .5;
      put(0, i, dx * m, dy * m, dz * m);
      m = .05 + Math.pow(rnd(), .8) * .38;
      put(1, i, dx * m, dy * m * .35, dz * m);
      m = Math.pow(rnd(), 1.2) * .18;
      put(2, i, dx * m, dy * m, dz * m);
      m = Math.pow(rnd(), .8) * .3;
      put(3, i, dx * m, dy * m, dz * m);
    } else if (t === T_RING) {
      ringId[i] = (i - SHELL - CORE) % RING_COUNT;
      // Arcs, not full circles: five clumps per ring.
      ringAngle[i] = Math.floor(rnd() * 5) * TAU / 5 + (rnd() - .5) * .9;
      ringLift[i] = (rnd() - .5) * .03;
    }

    // Background field: soft horizontal lanes with some free particles.
    const lane = i % 3;
    homeX[i] = rnd();
    homeY[i] = i % 5 < 2
      ? clamp(.17 + lane * .30 + Math.sin(homeX[i] * 5.5 + lane * .78) * .085 + (rnd() - .5) * .21, 0, 1)
      : rnd();
    homeZ[i] = rnd() * 2 - 1;
    driftX[i] = 8 + rnd() * 17; driftY[i] = 5 + rnd() * 11;
    driftF[i] = .15 + rnd() * .3; driftP[i] = rnd() * TAU;

    // Layers assemble from the inside out and dissolve from the outside in.
    const layer = t === T_CORE ? 0 : t === T_SHELL ? 1 : 2;
    delayIn[i] = layer * .32 + rnd() * .45;
    delayOut[i] = (2 - layer) * .08 + rnd() * .25;
    rateIn[i] = 2.1 + rnd() * 2.4;
    rateOut[i] = 1.6 + rnd() * 2;
    kOrb[i] = 30 + rnd() * 34;
    kField[i] = 5 + rnd() * 6;
    twist[i] = .25 + rnd() * .9;

    const sparkle = rnd();
    size[i] = sparkle > .97 ? 1.9 : sparkle > .8 ? 1.4 : .8 + rnd() * .4;
    tone[i] = t === T_DUST ? (sparkle > .9 ? 3 : sparkle > .5 ? 1 : 0) : t === T_CORE ? 3 : sparkle > .98 ? 5 : sparkle > .6 ? 3 : 2;
    tracer[i] = (t === T_RING ? i % 3 === 0 : t !== T_DUST && sparkle > .8) ? 1 : 0;
  }

  return {
    type, ringId, tgt, ringAngle, ringLift, homeX, homeY, homeZ, driftX, driftY, driftF, driftP,
    delayIn, delayOut, rateIn, rateOut, kOrb, kField, twist, size, tone, tracer, seed,
    x: new Float32Array(N), y: new Float32Array(N),
    vx: new Float32Array(N), vy: new Float32Array(N),
    eng: new Float32Array(N), lastX: new Float32Array(N), lastY: new Float32Array(N),
    placed: false,
  };
}

function makeSprite(core, edge) {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const c = canvas.getContext("2d");
  const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, core);
  g.addColorStop(.2, edge);
  g.addColorStop(1, "#00000000");
  c.fillStyle = g;
  c.fillRect(0, 0, size, size);
  return canvas;
}

// Rotation Rz(roll) * Rx(pitch) * Ry(yaw) written into m (row-major 3x3).
function setRotation(m, yaw, pitch, roll) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch), cz = Math.cos(roll), sz = Math.sin(roll);
  // Rx * Ry
  const b00 = cy, b01 = 0, b02 = sy;
  const b10 = sx * sy, b11 = cx, b12 = -sx * cy;
  m[0] = cz * b00 - sz * b10; m[1] = cz * b01 - sz * b11; m[2] = cz * b02 - sz * b12;
  m[3] = sz * b00 + cz * b10; m[4] = sz * b01 + cz * b11; m[5] = sz * b02 + cz * b12;
  m[6] = -cx * sy; m[7] = sx; m[8] = cx * cy;
}

function getFocusBounds(canvas, target) {
  const view = canvas.getBoundingClientRect();
  const region = target?.getBoundingClientRect();
  if (!region?.width || !region.height) return { x: 0, y: 0, width: view.width, height: view.height * .64 };
  return { x: region.left - view.left, y: region.top - view.top, width: region.width, height: region.height };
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
    const S = makeSystem();
    const glow = makeSprite("#ffffffff", "#62ddffaa");
    const hot = makeSprite("#ffffffff", "#ffffffcc");
    const bins = TONES.map(() => []);
    const trails = [], hotSpots = [];
    const Mshell = new Float64Array(9), Mcore = new Float64Array(9), Mring = new Float64Array(9);
    const weights = [1, 0, 0, 0];
    const ringNow = RING_SHAPE[0].r.map((r, i) => ({
      r, tx: RING_SHAPE[0].tx[i], tz: RING_SHAPE[0].tz[i], phase: i * 2.1,
      ux: 1, uy: 0, vx: 0, vy: 0, vz: 1, nx: 0, ny: 1, nz: 0,
    }));
    const manual = {
      on: false, shape: 0, scatter: false, px: .5, py: .5,
      input: { mode: "orb", present: true, x: .5, y: .5, px: .5, py: .5, pinch: 1, shape: "sphere", pose: "open", yaw: 0, pitch: 0, roll: 0, spread: .6, size: .19, burstId: 0 },
    };

    let focus, viewportWidth, viewportHeight;
    let x, y;
    let spin = 0;
    let active = false;
    let changedAt = -Infinity;
    let burstId = control?.current?.burstId;
    let scatter = false, scatterAt = -Infinity;
    let waveAt = -Infinity, waveX = 0, waveY = 0;
    let pendingPointer = null, pointer = null;
    let nextFieldFrame = 0;
    let presence = 0;
    let smoothYaw = 0, smoothPitch = 0, smoothRoll = 0, smoothSize = 1, smoothSpread = .6, squeeze = 0;
    let energyBeat = 0;

    function invalidateBounds() {
      focus = null;
      animationRef.current?.invalidate();
    }

    function stagePoint(event) {
      const bounds = canvas.getBoundingClientRect();
      const box = focus || getFocusBounds(canvas, focusRef?.current);
      manual.px = clamp((event.clientX - bounds.left - box.x) / box.width, 0, 1);
      manual.py = clamp((event.clientY - bounds.top - box.y) / box.height, 0, 1);
    }

    function trackPointer(event) {
      if (event.pointerType !== "mouse") return;
      pendingPointer = { x: event.clientX, y: event.clientY, at: performance.now() };
      if (manual.on) stagePoint(event);
    }

    function insideStage(event) {
      const region = focusRef?.current?.getBoundingClientRect();
      if (!region) return false;
      if (event.target instanceof Element && event.target.closest("button, a, input, textarea, select, form, header, footer, .standby-console")) return false;
      return event.clientX >= region.left && event.clientX <= region.right && event.clientY >= region.top && event.clientY <= region.bottom;
    }

    function clickStage(event) {
      if (event.button !== 0 || !insideStage(event)) return;
      if (event.shiftKey && manual.on) { manual.on = false; manual.scatter = true; }
      else manual.on = !manual.on;
      if (manual.on) stagePoint(event);
      animationRef.current?.invalidate();
    }

    function pressKey(event) {
      if (!manual.on || (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]"))) return;
      const index = Number(event.key) - 1;
      if (index >= 0 && index < SHAPES.length) { manual.shape = index; animationRef.current?.invalidate(); }
    }

    function frame({ width, height, dt, time, now, still }) {
      const resized = !focus || viewportWidth !== width || viewportHeight !== height;
      if (resized) {
        focus = getFocusBounds(canvas, focusRef?.current);
        viewportWidth = width;
        viewportHeight = height;
      }
      const hand = control?.current;
      const manualOn = manual.on && !hand?.present;
      let input = hand;
      if (manualOn) {
        const m = manual.input;
        m.x = m.px = manual.px; m.y = m.py = manual.py;
        m.yaw = (manual.px - .5) * 1.5; m.pitch = (manual.py - .5) * 1.2;
        m.shape = SHAPES[manual.shape];
        m.pose = manual.shape === 2 ? "fist" : "open";
        m.burstId = hand?.burstId ?? 0;
        input = m;
      }
      const forming = input?.mode === "orb";
      const handBurst = hand?.burstId !== burstId && hand?.mode === "pinched";
      burstId = hand?.burstId;
      const manualScatter = manual.scatter;
      manual.scatter = false;
      const isNewPinch = handBurst || manualScatter;

      if (pendingPointer) {
        const bounds = canvas.getBoundingClientRect();
        pointer = { x: pendingPointer.x - bounds.left, y: pendingPointer.y - bounds.top, at: pendingPointer.at };
        pendingPointer = null;
      }
      const cursor = !still && pointer && now - pointer.at < 550 ? pointer : null;
      const resting = !forming && !active && presence < .004 && !isNewPinch && time - changedAt >= 2.4 && !cursor;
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

      if (!S.placed) {
        for (let i = 0; i < N; i += 1) {
          S.x[i] = S.lastX[i] = S.homeX[i] * width;
          S.y[i] = S.lastY[i] = S.homeY[i] * height;
        }
        S.placed = true;
      }

      // Switching between field and orb, or a new pinch.
      if (forming !== active || isNewPinch) {
        changedAt = time;
        active = forming;
        scatter = !active && isNewPinch && !still;
        if (scatter) {
          scatterAt = time;
          const pinchX = cx + (clamp(input?.px ?? .5, 0, 1) - .5) * 2 * moveX;
          const pinchY = cy + (clamp(input?.py ?? .5, 0, 1) - .5) * 2 * moveY;
          let dx = pinchX - x, dy = pinchY - y;
          let distance = Math.hypot(dx, dy);
          if (manualScatter || distance < 2) { dx = .79; dy = -.61; distance = 1; }
          const dirX = dx / distance, dirY = dy / distance;
          for (let i = 0; i < N; i += 1) {
            if (S.type[i] === T_DUST) continue;
            const ox = S.x[i] - x, oy = S.y[i] - y, len = Math.hypot(ox, oy) || 1;
            const ux = ox / len, uy = oy / len;
            const speed = radius * (1.7 + S.seed[i] * 3.1);
            S.vx[i] += speed * (ux * .72 - uy * .42 * S.twist[i] + dirX * .5);
            S.vy[i] += speed * (uy * .72 + ux * .42 * S.twist[i] + dirY * .5);
            S.eng[i] = Math.min(S.eng[i], .35);
          }
          waveAt = time + .06;
          waveX = x;
          waveY = y;
        } else if (active) waveAt = -Infinity;
      }

      const age = time - changedAt;
      const assembly = active && age < 1.5 && !still;

      // Hand values, smoothed so a shaky hand does not shake the orb.
      const ease5 = still || resized ? 1 : 1 - Math.exp(-dt * 5);
      const live = forming && input.present;
      smoothYaw = mix(smoothYaw, live ? (input.yaw ?? 0) * .95 : 0, ease5);
      smoothPitch = mix(smoothPitch, live ? (input.pitch ?? 0) * .95 : 0, ease5);
      smoothRoll = mix(smoothRoll, live ? (input.roll ?? 0) * .9 : 0, ease5);
      smoothSize = mix(smoothSize, live ? clamp((input.size ?? .19) / .19, .8, 1.35) : 1, ease5);
      smoothSpread = mix(smoothSpread, live ? clamp(input.spread ?? .6, 0, 1) : .6, ease5);
      const pinchValue = live ? clamp(input.pinch ?? 1, 0, 1) : 1;
      squeeze = mix(squeeze, live && input.pose !== "fist" ? 1 - easeBetween(pinchValue, .26, .62) : 0, ease5);

      if (forming) {
        const wanted = Math.max(0, SHAPES.indexOf(input.shape));
        for (let s = 0; s < 4; s += 1) weights[s] += ((s === wanted ? 1 : 0) - weights[s]) * (still ? 1 : 1 - Math.exp(-dt * 5.5));
      }
      let weightSum = 0;
      for (let s = 0; s < 4; s += 1) weightSum += weights[s];
      for (let s = 0; s < 4; s += 1) weights[s] /= weightSum || 1;
      const wSphere = weights[0], wDisc = weights[1], wCore = weights[2], wRing = weights[3];

      const phaseNow = phaseRef.current;
      const speaking = phaseNow === "speaking", listening = phaseNow === "listening";
      const energy = clamp(wCore * .55 + smoothSpread * .25 + (speaking ? .35 : listening ? .18 : 0) + squeeze * .2, 0, 1);
      spin += dt * (listening ? .46 : .30) * (1 + smoothSpread * .6 + wCore * 1.4);
      energyBeat += dt * (speaking ? 7 : listening ? 3.4 : 1.6);

      let blendScale = 0;
      for (let s = 0; s < 4; s += 1) blendScale += weights[s] * SHAPE_SCALE[s];
      const orbScale = radius * blendScale * smoothSize * (1 + (smoothSpread - .6) * .12) * (1 - squeeze * .16) * (1 + .012 * Math.sin(time * 1.6));
      const pitchBase = .36 + wDisc * .16 + .05 * Math.sin(time * .5);
      setRotation(Mshell, spin + smoothYaw, pitchBase + smoothPitch, smoothRoll);
      setRotation(Mcore, spin * -1.9 + smoothYaw, pitchBase + smoothPitch, smoothRoll);
      setRotation(Mring, smoothYaw, pitchBase + smoothPitch, smoothRoll);

      // Blend the ring parameters, then advance each ring along its orbit.
      for (let r = 0; r < RING_COUNT; r += 1) {
        let rr = 0, tx = 0, tz = 0, w = 0;
        for (let s = 0; s < 4; s += 1) {
          const shape = RING_SHAPE[s];
          rr += weights[s] * shape.r[r]; tx += weights[s] * shape.tx[r]; tz += weights[s] * shape.tz[r]; w += weights[s] * shape.w[r];
        }
        const ringState = ringNow[r];
        ringState.r = rr; ringState.tx = tx; ringState.tz = tz;
        ringState.phase += dt * w * (1 + energy * .8);
        ringState.ux = Math.cos(tz); ringState.uy = Math.sin(tz);
        ringState.vx = Math.sin(tx) * Math.sin(tz); ringState.vy = -Math.sin(tx) * Math.cos(tz); ringState.vz = Math.cos(tx);
        ringState.nx = -Math.cos(tx) * Math.sin(tz); ringState.ny = Math.cos(tx) * Math.cos(tz); ringState.nz = Math.sin(tx);
      }

      const waveAmp = speaking ? .04 : listening ? .016 : .006;
      const scanLevel = Math.sin(time * .8);
      const releaseFlight = scatter && !active ? easeBetween(time - scatterAt, .25, 2.0) * .95 + .05 : 1;
      const goal = active ? 1 : 0;
      const cursorOn = cursor && !active;
      let engagedSum = 0, engagedCount = 0;
      for (const bin of bins) bin.length = 0;
      trails.length = 0;
      hotSpots.length = 0;

      for (let i = 0; i < N; i += 1) {
        const t = S.type[i];
        const hx = S.homeX[i] * width + S.driftX[i] * Math.sin(time * S.driftF[i] + S.driftP[i]);
        const hy = S.homeY[i] * height + S.driftY[i] * Math.cos(time * S.driftF[i] * .8 + S.driftP[i]);
        let tx = hx, ty = hy;
        let e = 0, zn = S.homeZ[i] * .5, boost = 0;

        if (t !== T_DUST) {
          // Per-particle engagement toward the orb (or back to the field), staggered by layer.
          const wake = changedAt + (active ? S.delayIn[i] : S.delayOut[i]);
          if (still) S.eng[i] = goal;
          else if (time >= wake) S.eng[i] += (goal - S.eng[i]) * (1 - Math.exp(-dt * (active ? S.rateIn[i] : S.rateOut[i])));
          e = S.eng[i];
          engagedSum += e; engagedCount += 1;

          if (e > .001) {
            // Blend the four shape targets in orb space.
            let ox, oy, oz, m;
            if (t === T_RING) {
              const ringState = ringNow[S.ringId[i]];
              const a = S.ringAngle[i] + ringState.phase;
              const ca = Math.cos(a) * ringState.r, sa = Math.sin(a) * ringState.r, lift = S.ringLift[i];
              ox = ca * ringState.ux + sa * ringState.vx + lift * ringState.nx;
              oy = ca * ringState.uy + sa * ringState.vy + lift * ringState.ny;
              oz = sa * ringState.vz + lift * ringState.nz;
              m = Mring;
            } else {
              const k = i * 3;
              ox = wSphere * S.tgt[0][k] + wDisc * S.tgt[1][k] + wCore * S.tgt[2][k] + wRing * S.tgt[3][k];
              oy = wSphere * S.tgt[0][k + 1] + wDisc * S.tgt[1][k + 1] + wCore * S.tgt[2][k + 1] + wRing * S.tgt[3][k + 1];
              oz = wSphere * S.tgt[0][k + 2] + wDisc * S.tgt[1][k + 2] + wCore * S.tgt[2][k + 2] + wRing * S.tgt[3][k + 2];
              // Scan band sweeping through the shape, surface ripples and core tremor.
              const metric = oy * (1 - wDisc) + (Math.hypot(ox, oz) - 1) * wDisc;
              if (Math.abs(metric - scanLevel) < .055) boost += 2.4;
              const ripple = 1 + waveAmp * Math.sin(oy * 7 - energyBeat * 2.4 + S.seed[i] * 2) + squeeze * .02 * Math.sin(energyBeat * 5 + S.seed[i] * 40);
              ox *= ripple; oy *= ripple; oz *= ripple;
              if (wCore > .02) {
                const shake = wCore * .028;
                ox += (Math.random() - .5) * shake; oy += (Math.random() - .5) * shake; oz += (Math.random() - .5) * shake;
              }
              m = t === T_CORE ? Mcore : Mshell;
            }
            const rx = m[0] * ox + m[1] * oy + m[2] * oz;
            const ry = m[3] * ox + m[4] * oy + m[5] * oz;
            const rz = m[6] * ox + m[7] * oy + m[8] * oz;
            const persp = 1 / (1 - rz * FOV);
            tx = mix(hx, x + rx * orbScale * persp, e);
            ty = mix(hy, y + ry * orbScale * persp, e);
            zn = mix(zn, rz, e);
          }
        } else if (presence > .01 && !still) {
          // Loose dust gets caught in a slow swirl around the orb.
          const dx = S.x[i] - x, dy = S.y[i] - y, d = Math.hypot(dx, dy) + 1, reach = radius * 3;
          if (d < reach) {
            const pull = presence * (1 - d / reach) * dt * 6;
            S.vx[i] += (-dy / d * 70 - dx / d * 10) * pull;
            S.vy[i] += (dx / d * 70 - dy / d * 10) * pull;
          }
        }

        // Spring toward the target; stiff when part of the orb, loose in the field.
        if (still) {
          S.x[i] = tx; S.y[i] = ty; S.vx[i] = S.vy[i] = 0;
        } else {
          const k = mix(S.kField[i] * (t === T_DUST ? 1 : releaseFlight), S.kOrb[i], e);
          const damp = 2 * Math.sqrt(k) * mix(1, .8, e);
          let ax = k * (tx - S.x[i]) - damp * S.vx[i];
          let ay = k * (ty - S.y[i]) - damp * S.vy[i];
          if (t !== T_DUST && e > .002 && e < .998) {
            // Spiral while flying in: push sideways around the orb center.
            const dx = x - S.x[i], dy = y - S.y[i], d = Math.hypot(dx, dy) + 1;
            const swirl = e * (1 - e) * Math.min(d, radius * 3) * S.twist[i] * 12.8 * (active ? 1 : -.6);
            ax += -dy / d * swirl; ay += dx / d * swirl;
          }
          if (cursorOn) {
            const dx = S.x[i] - cursor.x, dy = S.y[i] - cursor.y, d2 = dx * dx + dy * dy;
            if (d2 < 12100 && d2 > .01) {
              const d = Math.sqrt(d2), force = (1 - d / 110) * (1 - (now - cursor.at) / 550) * 1100;
              ax += dx / d * force; ay += dy / d * force;
            }
          }
          S.vx[i] += ax * dt; S.vy[i] += ay * dt;
          S.x[i] += S.vx[i] * dt; S.y[i] += S.vy[i] * dt;
        }

        const sx = S.x[i], sy = S.y[i];
        const speed2 = (sx - S.lastX[i]) ** 2 + (sy - S.lastY[i]) ** 2;
        let toneIndex = S.tone[i] + e * (t === T_CORE ? 2 : t === T_RING ? 1.2 : zn * 1.7 + .3) + boost + e * energy * (t === T_CORE ? 1.6 : .5);
        if (t === T_DUST) toneIndex += presence * .9;
        toneIndex = clamp(Math.round(toneIndex), 0, 7);

        const depthScale = t === T_DUST ? 1 + S.homeZ[i] * .22 : 1 / (1 - zn * FOV * e);
        const base = S.size[i] * depthScale * (1 + e * (.2 + energy * .3));
        bins[toneIndex].push(sx, sy, base);

        if (!resized && S.tracer[i] && speed2 > 1.2 && !still) {
          // A short comet tail along the last movement, never longer than a few dozen pixels.
          const length = Math.sqrt(speed2);
          const scale = Math.min(e > .9 ? 1.6 : 2.4, (e > .9 ? 14 : 30) / length);
          trails.push(sx - (sx - S.lastX[i]) * scale, sy - (sy - S.lastY[i]) * scale, sx, sy);
        }
        if (S.tracer[i] && toneIndex >= 6 && e > .3 && S.seed[i] > .5) hotSpots.push(sx, sy, base * (toneIndex === 7 ? 6.5 : 4.5));
        S.lastX[i] = sx; S.lastY[i] = sy;
      }

      presence = still ? goal : engagedCount ? engagedSum / engagedCount : 0;

      // ---------- draw ----------
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";

      if (presence > .005) {
        const halo = ctx.createRadialGradient(x, y, 0, x, y, orbScale * 2.1);
        halo.addColorStop(0, `rgba(70,190,255,${(.10 + energy * .18) * presence})`);
        halo.addColorStop(.35, `rgba(24,110,200,${.10 * presence})`);
        halo.addColorStop(1, "rgba(10,60,140,0)");
        ctx.fillStyle = halo;
        ctx.fillRect(x - orbScale * 2.2, y - orbScale * 2.2, orbScale * 4.4, orbScale * 4.4);
        const hotRadius = orbScale * (.34 + wCore * .1);
        const hotCore = ctx.createRadialGradient(x, y, 0, x, y, hotRadius);
        hotCore.addColorStop(0, `rgba(230,250,255,${(.16 + energy * .3) * presence})`);
        hotCore.addColorStop(1, "rgba(98,221,255,0)");
        ctx.fillStyle = hotCore;
        ctx.fillRect(x - hotRadius, y - hotRadius, hotRadius * 2, hotRadius * 2);
      }
      if (assembly) {
        const intake = easeBetween(age, .03, .45) * (1 - easeBetween(age, .48, .94));
        if (intake > .002) drawAssemblyCharge(ctx, x, y, radius, intake, spin);
      }

      if (presence > .03) drawRings(ctx, ringNow, Mring, x, y, orbScale, presence);

      if (trails.length) {
        ctx.beginPath();
        for (let i = 0; i < trails.length; i += 4) { ctx.moveTo(trails[i], trails[i + 1]); ctx.lineTo(trails[i + 2], trails[i + 3]); }
        ctx.strokeStyle = "rgba(120,225,255,.45)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      for (let index = 0; index < bins.length; index += 1) {
        ctx.fillStyle = TONES[index];
        const bin = bins[index];
        for (let offset = 0; offset < bin.length; offset += 3) {
          const size = bin[offset + 2];
          ctx.fillRect(bin[offset] - size / 2, bin[offset + 1] - size / 2, size, size);
        }
      }

      // Bright sparks get a soft bloom.
      ctx.globalAlpha = .4 * presence;
      for (let i = 0; i < hotSpots.length; i += 3) {
        const size = hotSpots[i + 2];
        ctx.drawImage(size > 7.5 ? hot : glow, hotSpots[i] - size / 2, hotSpots[i + 1] - size / 2, size, size);
      }
      ctx.globalAlpha = 1;

      const waveAge = time - waveAt;
      if (waveAge >= 0 && waveAge < .65 && !still) drawScatterWave(ctx, waveX, waveY, radius, waveAge);
      ctx.globalCompositeOperation = "source-over";

      if (presence > .5) drawReadout(ctx, x, y, radius, presence, weights, smoothYaw, smoothPitch, smoothSize, smoothSpread, width);
    }

    const animation = observeCanvas(canvas, ctx, frame, { maxDpr: 1.5 });
    animationRef.current = animation;
    const focusObserver = new ResizeObserver(invalidateBounds);
    if (focusRef?.current) focusObserver.observe(focusRef.current);
    window.addEventListener("pointermove", trackPointer, { passive: true });
    window.addEventListener("pointerdown", clickStage);
    window.addEventListener("keydown", pressKey);
    return () => {
      animationRef.current = null;
      animation.dispose();
      focusObserver.disconnect();
      window.removeEventListener("pointermove", trackPointer);
      window.removeEventListener("pointerdown", clickStage);
      window.removeEventListener("keydown", pressKey);
    };
  }, [control, focusRef]);

  useEffect(() => { animationRef.current?.invalidate(); }, [phase, gesture]);

  return <canvas ref={canvasRef} className="standby-particle-field" aria-hidden="true" />;
}

function project(m, ring, a, radius, x, y, scale) {
  const ca = Math.cos(a) * radius, sa = Math.sin(a) * radius;
  const ox = ca * ring.ux + sa * ring.vx, oy = ca * ring.uy + sa * ring.vy, oz = sa * ring.vz;
  const rx = m[0] * ox + m[1] * oy + m[2] * oz, ry = m[3] * ox + m[4] * oy + m[5] * oz, rz = m[6] * ox + m[7] * oy + m[8] * oz;
  const persp = 1 / (1 - rz * FOV);
  return [x + rx * scale * persp, y + ry * scale * persp];
}

/** Thin projected orbit lines and a rotating tick dial on the outer ring. */
function drawRings(ctx, rings, m, x, y, scale, presence) {
  ctx.save();
  ctx.lineWidth = 1;
  for (let r = 0; r < RING_COUNT; r += 1) {
    const ring = rings[r];
    ctx.beginPath();
    const steps = 96;
    for (let s = 0; s <= steps; s += 1) {
      const [px, py] = project(m, ring, s / steps * TAU, ring.r, x, y, scale);
      if (s) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.strokeStyle = `rgba(98,221,255,${(.13 + r * .02) * presence})`;
    ctx.stroke();
  }
  const ring = rings[RING_COUNT - 1];
  ctx.beginPath();
  const ticks = 72;
  for (let s = 0; s < ticks; s += 1) {
    const a = s / ticks * TAU + ring.phase * .4;
    const long = s % 6 === 0;
    const [x1, y1] = project(m, ring, a, ring.r * 1.045, x, y, scale);
    const [x2, y2] = project(m, ring, a, ring.r * (long ? 1.105 : 1.075), x, y, scale);
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  }
  ctx.strokeStyle = `rgba(150,236,255,${.34 * presence})`;
  ctx.stroke();
  ctx.restore();
}

/** Small HUD text to one side of the orb. */
function drawReadout(ctx, x, y, radius, presence, weights, yaw, pitch, size, spread, width) {
  const left = x + radius * 1.78;
  if (left + 120 > width) return;
  let shape = 0;
  for (let s = 1; s < 4; s += 1) if (weights[s] > weights[shape]) shape = s;
  const deg = (v) => `${v >= 0 ? "+" : "-"}${Math.abs(Math.round(v * 57.3)).toString().padStart(2, "0")}°`;
  const lines = [
    ["MODE", SHAPE_LABEL[shape]],
    ["TILT", `${deg(yaw)} ${deg(pitch)}`],
    ["SCALE", `${size.toFixed(2)}×`],
    ["SPREAD", `${Math.round(spread * 100)}%`],
  ];
  ctx.save();
  ctx.globalAlpha = .75 * clamp((presence - .5) * 2, 0, 1);
  ctx.font = "10.5px ui-monospace, SFMono-Regular, Consolas, monospace";
  ctx.textBaseline = "middle";
  ctx.strokeStyle = "rgba(98,221,255,.5)";
  ctx.beginPath();
  ctx.moveTo(left - 14, y - 26); ctx.lineTo(left - 6, y - 26); ctx.lineTo(left - 6, y + 40); ctx.lineTo(left - 14, y + 40);
  ctx.stroke();
  lines.forEach(([label, value], index) => {
    const row = y - 18 + index * 17;
    ctx.fillStyle = "rgba(98,221,255,.62)";
    ctx.fillText(label, left, row);
    ctx.fillStyle = "rgba(220,248,255,.95)";
    ctx.fillText(value, left + 56, row);
  });
  ctx.restore();
}
