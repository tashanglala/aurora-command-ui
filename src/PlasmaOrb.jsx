import React, { useEffect, useRef } from "react";
import { observeCanvas } from "./observeCanvas.js";

// AURORA standby orb: a living plasma core.
// Dust rushes into one point, flashes with a horizontal lens flare, then blooms into
// electric tendrils. Hand shapes (see orbGesture.js) and the pointer reshape it live.

const TAU = Math.PI * 2;
const TENDRILS = 46;
const SEGMENTS = 16;
const PARTICLES = 1500;
const CONVERGE = 0.62;      // dust pulled into the point
const FORM_TIME = 1.6;      // bloom finished
const COLLAPSE = 0.34;      // orb pulled back into the point
const RELEASE = 1.25;       // dust back in the field
const HOLD_TO_FORM_MS = 220;
const INTERACTIVE = "button, a, input, select, textarea, form, label, .standby-header, .standby-footer, .standby-preview, .wake-transcript";

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const easeOut = (t) => 1 - (1 - t) ** 3;
const easeIn = (t) => t * t * t;
const damp = (current, target, rate, dt) => mix(current, target, 1 - Math.exp(-rate * dt));

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const norm = ([x, y, z]) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
const cross = ([ax, ay, az], [bx, by, bz]) => [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];

function makeSprite(inner, outer, size = 64) {
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = size;
  const g = sprite.getContext("2d");
  const r = size / 2;
  const gradient = g.createRadialGradient(r, r, 0, r, r, r);
  gradient.addColorStop(0, `rgba(${inner},1)`);
  gradient.addColorStop(0.16, `rgba(${outer},.85)`);
  gradient.addColorStop(0.42, `rgba(${outer},.22)`);
  gradient.addColorStop(1, `rgba(${outer},0)`);
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  return sprite;
}

function makeTendrils(rand) {
  return Array.from({ length: TENDRILS }, (_, i) => {
    // Golden-angle spread keeps tendrils even around the sphere, with a little chaos.
    const y = 1 - ((i + 0.5) / TENDRILS) * 2;
    const ring = Math.sqrt(1 - y * y);
    const angle = i * 2.39996 + rand() * 0.5;
    const dir = norm([Math.cos(angle) * ring + (rand() - 0.5) * 0.25, y + (rand() - 0.5) * 0.2, Math.sin(angle) * ring + (rand() - 0.5) * 0.25]);
    const u = norm(cross(dir, Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const v = cross(dir, u);
    return {
      dir, u, v,
      len: 0.72 + rand() * 0.38,
      seed: rand() * 100,
      speed: 0.6 + rand() * 0.9,
      weight: 0.55 + rand() * 0.75,
      pts: new Float32Array((SEGMENTS + 1) * 3),
      pull: 0,
    };
  });
}

function makeParticles(rand) {
  return Array.from({ length: PARTICLES }, (_, i) => {
    const share = i / PARTICLES;
    const type = share < 0.56 ? "wisp" : share < 0.84 ? "shell" : "spark";
    const lane = i % 3;
    const fx = rand();
    const fy = i % 5 < 2
      ? clamp(0.17 + lane * 0.3 + Math.sin(fx * 5.5 + lane * 0.78) * 0.085 + (rand() - 0.5) * 0.21)
      : rand();
    const sy = rand() * 2 - 1, sa = rand() * TAU, sr = Math.sqrt(1 - sy * sy);
    const pick = rand();
    return {
      type,
      k: Math.floor(rand() * TENDRILS),
      t: type === "wisp" ? clamp(0.12 + Math.pow(rand(), 0.75) * 0.95, 0, 1) : 0,
      jx: rand() * 2 - 1, jy: rand() * 2 - 1, jr: 0.4 + rand() * 1.4, ph: rand() * TAU,
      dir: [Math.cos(sa) * sr, sy, Math.sin(sa) * sr],
      rad: 0.66 + rand() * 0.38,
      orbitR: 1.06 + rand() * 0.36,
      orbitA: rand() * TAU,
      orbitSpeed: (0.55 + rand() * 0.9) * (rand() < 0.5 ? -1 : 1),
      orbitTilt: (rand() - 0.5) * 2.4,
      ring: i % 3,
      fx, fy,
      driftX: (rand() - 0.5) * 34, driftY: (rand() - 0.5) * 22,
      size: 0.55 + rand() * 0.9,
      sprite: type === "spark" ? (pick < 0.5 ? "white" : "cyan") : pick < 0.36 ? "violet" : pick < 0.78 ? "blue" : "cyan",
      delay: rand() * 0.16,
      spin: 1.4 + rand() * 1.8,
      x: null, y: null, fromX: 0, fromY: 0, vx: 0, vy: 0, px: null, py: null,
    };
  });
}

function getFocusBounds(canvas, target) {
  const view = canvas.getBoundingClientRect();
  const region = target?.getBoundingClientRect();
  if (!region?.width || !region.height) return { x: 0, y: 0, width: view.width, height: view.height * 0.64 };
  return { x: region.left - view.left, y: region.top - view.top, width: region.width, height: region.height };
}

export default function PlasmaOrb({ control, focusRef, phase = "sleep", gesture }) {
  const canvasRef = useRef(null);
  const phaseRef = useRef(phase);
  const animationRef = useRef(null);
  phaseRef.current = phase;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    const rand = random(51871);
    const tendrils = makeTendrils(rand);
    const particles = makeParticles(rand);
    const sprites = {
      white: makeSprite("255,255,255", "190,240,255"),
      cyan: makeSprite("225,255,255", "80,215,255"),
      blue: makeSprite("205,225,255", "70,120,255"),
      violet: makeSprite("230,215,255", "135,95,255"),
    };

    let focus, viewportWidth, viewportHeight;
    // orb state: field | orb | collapse | scatter
    let state = "field";
    let stateAt = -Infinity;
    let burstId = control?.current?.burstId;
    let novaId = control?.current?.novaId;
    let novaAt = -Infinity, novaPower = 1;
    const waves = [];
    // smoothed controls
    let cx = null, cy = null, scale = 1, flat = 0, energy = 1, roll = 0, rings = 0, charge = 0, attract = 0;
    let ax = 0, ay = 0, spin = 0, bloomFrom = 1, lastBloom = 0;
    // pointer
    let pendingPointer = null, pointer = null;
    let held = false, downAt = 0, pendingClick = null;
    let nextFieldFrame = 0;

    function invalidateBounds() {
      focus = null;
      animationRef.current?.invalidate();
    }

    const toCanvas = (event) => {
      const bounds = canvas.getBoundingClientRect();
      return { x: event.clientX - bounds.left, y: event.clientY - bounds.top, at: performance.now() };
    };
    function onPointerMove(event) {
      pendingPointer = toCanvas(event);
      animationRef.current?.invalidate();
    }
    function onPointerDown(event) {
      if (event.button > 0 || !event.target?.closest?.(".standby") || event.target.closest(INTERACTIVE)) return;
      held = true;
      downAt = performance.now();
      pendingPointer = toCanvas(event);
      animationRef.current?.invalidate();
    }
    function onPointerUp(event) {
      if (!held) return;
      held = false;
      if (performance.now() - downAt < HOLD_TO_FORM_MS) pendingClick = toCanvas(event);
      animationRef.current?.invalidate();
    }

    function capture() {
      for (const p of particles) {
        p.fromX = p.x ?? 0;
        p.fromY = p.y ?? 0;
      }
    }

    function frame({ width, height, dt, time, now, still }) {
      const resized = !focus || viewportWidth !== width || viewportHeight !== height;
      if (resized) {
        focus = getFocusBounds(canvas, focusRef?.current);
        viewportWidth = width;
        viewportHeight = height;
      }
      if (pendingPointer) { pointer = pendingPointer; pendingPointer = null; }

      const input = control?.current;
      const handOrb = input?.mode === "orb";
      const manual = held && now - downAt >= HOLD_TO_FORM_MS && !input?.present;
      const forming = handOrb || manual;
      const form = handOrb ? input.form || "sphere" : "sphere";
      const isNewPinch = input?.burstId !== burstId && input?.mode === "pinched";
      burstId = input?.burstId;
      if (input?.novaId !== novaId) {
        novaId = input?.novaId;
        if (state === "orb") { novaAt = time; novaPower = 1; }
      }

      const R = Math.min(focus.width * 0.24, focus.height * 0.28, 196);
      if (!(R > 0)) return;
      const unit = R / 170;
      const homeX = focus.x + focus.width / 2, homeY = focus.y + focus.height / 2;
      cx ??= homeX; cy ??= homeY;

      // ---- state changes ----
      if (forming && state !== "orb") {
        capture();
        state = "orb";
        stateAt = time;
      } else if (!forming && state === "orb") {
        capture();
        bloomFrom = lastBloom;
        stateAt = time;
        if (isNewPinch && !still) {
          state = "scatter";
          const px = cx + (clamp(input?.px ?? 0.5) - 0.5) * focus.width * 0.5;
          const py = cy + (clamp(input?.py ?? 0.5) - 0.5) * focus.height * 0.5;
          let dx = px - cx, dy = py - cy;
          const d = Math.hypot(dx, dy);
          if (d > 2) { dx /= d; dy /= d; } else { dx = 0.79; dy = -0.61; }
          for (const p of particles) {
            const ox = p.fromX - cx, oy = p.fromY - cy;
            const l = Math.hypot(ox, oy) || 1;
            const kick = R * (1.6 + p.jr * 1.7);
            p.vx = (ox / l * 0.85 + dx * 0.55 + (p.jx * 0.3)) * kick;
            p.vy = (oy / l * 0.85 + dy * 0.55 + (p.jy * 0.3)) * kick;
          }
          waves.push({ at: time, x: cx, y: cy, to: R * 2.8, life: 0.85, power: 0.9 });
        } else state = "collapse";
      }
      if ((state === "collapse" || state === "scatter") && time - stateAt > RELEASE) state = "field";

      // clicks: a quick tap sends a pulse; on a live orb it is a small burst
      if (pendingClick) {
        waves.push({ at: time, x: pendingClick.x, y: pendingClick.y, to: R * 2.6, life: 0.75, power: 0.6 });
        if (state === "orb" && Math.hypot(pendingClick.x - cx, pendingClick.y - cy) < R * 2.2) { novaAt = time; novaPower = 0.45; }
        pendingClick = null;
      }

      const age = time - stateAt;
      const cursor = pointer && !still && now - pointer.at < 1600 ? pointer : null;
      const transient = state !== "field" || waves.length || cursor || held;
      if (!still && !transient && !resized && now < nextFieldFrame) return;
      nextFieldFrame = transient ? 0 : now + 32;

      // ---- smoothed controls ----
      const present = handOrb && input.present && !still;
      const moveX = Math.min(focus.width * 0.15, 110), moveY = Math.min(focus.height * 0.12, 60);
      let targetX = homeX, targetY = homeY;
      if (present && form !== "point") {
        targetX += (clamp(input.x) - 0.5) * 2 * moveX;
        targetY += (clamp(input.y) - 0.5) * 2 * moveY;
      } else if (manual && pointer) {
        targetX = mix(homeX, pointer.x, 0.35);
        targetY = mix(homeY, pointer.y, 0.35);
      }
      cx = still || resized ? targetX : damp(cx, targetX, 7, dt);
      cy = still || resized ? targetY : damp(cy, targetY, 7, dt);

      const handScale = present && input.size > 0 ? clamp(input.size / 0.22, 0.72, 1.4) : 1;
      const scaleTarget = (form === "fist" ? 0.4 : form === "point" ? 0.86 : 1) * handScale;
      scale = still ? scaleTarget : damp(scale, scaleTarget, form === "fist" ? 9 : 5, dt);
      const flatTarget = form === "flat" ? 1 : present ? clamp((input.flat - 0.28) / 0.55, 0, 0.3) : 0;
      flat = still ? flatTarget : damp(flat, flatTarget, 4.5, dt);
      charge = form === "fist" ? Math.min(1, charge + dt / 1.1) : damp(charge, 0, 6, dt);
      const phaseNow = phaseRef.current;
      const voice = phaseNow === "speaking" ? 0.45 : phaseNow === "listening" ? 0.22 : 0;
      const energyTarget = 0.9 + voice + (present ? input.spread * 0.4 : 0) + charge * 0.9;
      energy = damp(energy, energyTarget, 4, dt);
      const rollTarget = present ? clamp(input.roll, -1.2, 1.2) : 0;
      roll = still ? rollTarget : damp(roll, rollTarget, 6, dt);
      rings = damp(rings, form === "ring" ? 1 : 0, 3.5, dt);

      // attractor: fingertip when pointing, otherwise the mouse near the orb
      let attractTarget = 0;
      if (present && form === "point") {
        ax = damp(ax, focus.x + clamp(input.tipX) * focus.width, 14, dt);
        ay = damp(ay, focus.y + clamp(input.tipY) * focus.height, 14, dt);
        attractTarget = 1;
      } else if (cursor && state === "orb") {
        const d = Math.hypot(cursor.x - cx, cursor.y - cy);
        if (d < R * 3.2 && d > R * 0.2) {
          ax = cursor.x; ay = cursor.y;
          attractTarget = clamp((R * 3.2 - d) / (R * 1.6)) * (held ? 1 : 0.85);
        }
      }
      attract = still ? 0 : damp(attract, attractTarget, 8, dt);

      const novaAge = time - novaAt;
      const nova = novaAge >= 0 && novaAge < 1.6 ? Math.exp(-novaAge * 2.6) * (1 - Math.exp(-novaAge * 28)) * novaPower : 0;
      if (nova > 0 && novaAge < dt * 1.5 && !still) waves.push({ at: time, x: cx, y: cy, to: R * (2 + 1.2 * novaPower), life: 1, power: novaPower });

      // bloom: how far the plasma has opened (0 = a single point)
      let bloom = 0, converge = 1, plasma = 0;
      if (state === "orb") {
        if (still) { bloom = 1; plasma = 1; converge = 1; }
        else {
          converge = clamp(age / CONVERGE);
          bloom = easeOut(clamp((age - CONVERGE) / (FORM_TIME - CONVERGE)));
          plasma = age >= CONVERGE * 0.85 ? 1 : 0;
        }
      } else if (state === "collapse") {
        bloom = bloomFrom * (1 - easeIn(clamp(age / COLLAPSE)));
        plasma = age < COLLAPSE ? 1 : 0;
      } else if (state === "scatter") {
        bloom = bloomFrom * (1 + age * 0.8);
        plasma = 1 - smooth(clamp(age / 0.32));
      }
      lastBloom = state === "orb" ? bloom : 0;

      const S = R * scale * bloom * (1 + nova * 0.55);
      const shake = charge * R * 0.018;
      const ox = cx + (shake ? (Math.random() - 0.5) * shake : 0);
      const oy = cy + (shake ? (Math.random() - 0.5) * shake : 0);

      spin += dt * (0.32 + energy * 0.14 + flat * 1.25 + charge * 1.8);
      const cs = Math.cos(spin), sn = Math.sin(spin);
      const tilt = 0.3;
      const ct = Math.cos(tilt), st = Math.sin(tilt);
      const cr = Math.cos(roll), sr = Math.sin(roll);
      const flatK = 1 - 0.88 * flat;
      let projX = 0, projY = 0, projZ = 0;
      const project = (x, y, z, swirl) => {
        if (swirl) {
          const c = Math.cos(swirl), s = Math.sin(swirl);
          const nx = x * c - z * s; z = x * s + z * c; x = nx;
        }
        y *= flatK;
        const x1 = x * cs - z * sn, z1 = x * sn + z * cs;
        const y2 = y * ct - z1 * st, z2 = y * st + z1 * ct;
        const x3 = x1 * cr - y2 * sr, y3 = x1 * sr + y2 * cr;
        const persp = 1 / (1 - z2 * 0.16);
        projX = ox + x3 * S * persp;
        projY = oy + y3 * S * persp;
        projZ = z2;
      };

      // ---- tendrils ----
      const tendrilsOn = plasma > 0 && S > 0.5;
      if (tendrilsOn) {
        const amp = 0.1 + 0.06 * energy + 0.22 * charge;
        const attractAngle = Math.atan2(ay - oy, ax - ox);
        const attractDist = Math.hypot(ax - ox, ay - oy);
        for (const td of tendrils) {
          const { dir, u, v, seed, speed, pts } = td;
          const reach = td.len * (1 + energy * 0.1) * (1 - charge * 0.25);
          for (let i = 0; i <= SEGMENTS; i++) {
            const t = i / SEGMENTS;
            const r = mix(0.06, reach, t);
            const n1 = Math.sin(t * 6.5 + time * speed * 2.6 + seed) * 0.55 + Math.sin(t * 13.1 - time * speed * 4.3 + seed * 1.7) * 0.3 + Math.sin(t * 23 + time * 7.1 + seed * 3.1) * 0.15;
            const n2 = Math.cos(t * 7.3 - time * speed * 2.2 + seed * 0.7) * 0.55 + Math.sin(t * 15.7 + time * speed * 3.9 + seed * 2.3) * 0.3 + Math.cos(t * 27 - time * 6.3 + seed) * 0.15;
            const a = amp * Math.pow(t, 0.8);
            project(dir[0] * r + (u[0] * n1 + v[0] * n2) * a, dir[1] * r + (u[1] * n1 + v[1] * n2) * a, dir[2] * r + (u[2] * n1 + v[2] * n2) * a, flat * 2.7 * t);
            pts[i * 3] = projX; pts[i * 3 + 1] = projY; pts[i * 3 + 2] = projZ;
          }
          // bend toward the attractor like a plasma lamp touched by a finger
          td.pull = 0;
          if (attract > 0.01) {
            const tipX = pts[SEGMENTS * 3], tipY = pts[SEGMENTS * 3 + 1];
            const diff = Math.atan2(tipY - oy, tipX - ox) - attractAngle;
            const facing = Math.max(0, Math.cos(diff));
            const pull = attract * Math.pow(facing, 10);
            td.pull = pull;
            if (pull > 0.01) {
              const nx = -(ay - oy) / (attractDist || 1), ny = (ax - ox) / (attractDist || 1);
              for (let i = 1; i <= SEGMENTS; i++) {
                const t = i / SEGMENTS;
                const jag = (Math.sin(t * 31 + time * 23 + seed) + Math.sin(t * 57 - time * 31)) * R * 0.035 * Math.sin(Math.PI * t);
                const lx = ox + (ax - ox) * t + nx * jag, ly = oy + (ay - oy) * t + ny * jag;
                const w = pull * Math.pow(t, 0.9);
                pts[i * 3] = mix(pts[i * 3], lx, w);
                pts[i * 3 + 1] = mix(pts[i * 3 + 1], ly, w);
              }
            }
          }
        }
      }

      // ---- particles ----
      const driftX = Math.sin(time * 0.27), driftY = Math.cos(time * 0.22);
      const ringTilt = [0.5, -0.75, 1.45];
      for (const p of particles) {
        const fieldX = p.fx * width + p.driftX * driftX;
        const fieldY = p.fy * height + p.driftY * driftY;
        let x = fieldX, y = fieldY, alpha = 0.55, size = 1.6 * p.size, glow = false;

        // where this particle sits on the live orb
        let orbX = ox, orbY = oy, orbZ = 0;
        if (S > 0.5) {
          if (p.type === "wisp") {
            const td = tendrils[p.k];
            const f = p.t * SEGMENTS, i0 = Math.min(SEGMENTS - 1, Math.floor(f)), w = f - i0;
            const pts = td.pts;
            orbX = mix(pts[i0 * 3], pts[i0 * 3 + 3], w);
            orbY = mix(pts[i0 * 3 + 1], pts[i0 * 3 + 4], w);
            orbZ = mix(pts[i0 * 3 + 2], pts[i0 * 3 + 5], w);
            const puff = S * (0.02 + 0.085 * p.t) * (1 + charge * 0.6);
            orbX += puff * p.jx * Math.cos(time * p.jr + p.ph);
            orbY += puff * p.jy * Math.sin(time * p.jr * 0.8 + p.ph);
          } else if (p.type === "shell") {
            const wob = 1 + Math.sin(time * p.jr + p.ph) * 0.05;
            project(p.dir[0] * p.rad * wob, p.dir[1] * p.rad * wob, p.dir[2] * p.rad * wob, flat * 2.2 * p.rad);
            orbX = projX; orbY = projY; orbZ = projZ;
          } else {
            const a = p.orbitA + time * p.orbitSpeed * (1 + energy * 0.35 + flat * 0.8);
            const r = p.orbitR * (1 + rings * 0.22);
            let x0 = Math.cos(a) * r, y0 = 0, z0 = Math.sin(a) * r;
            const tiltA = mix(p.orbitTilt, ringTilt[p.ring], rings);
            const c = Math.cos(tiltA), s = Math.sin(tiltA);
            const y1 = y0 * c - z0 * s; z0 = y0 * s + z0 * c; y0 = y1;
            // a disc keeps sparks in its plane
            if (flat > 0.01) { y0 *= 1 - flat; }
            project(x0, y0, z0, 0);
            orbX = projX; orbY = projY; orbZ = projZ;
          }
        }

        if (state === "orb") {
          const local = still ? 1 : clamp((age - p.delay) / (CONVERGE - p.delay));
          if (local < 1) {
            // spiral into the point, accelerating
            const c = easeIn(local);
            const dx = p.fromX - ox, dy = p.fromY - oy;
            const dist = Math.hypot(dx, dy) * (1 - c);
            const ang = Math.atan2(dy, dx) + c * p.spin;
            x = ox + Math.cos(ang) * dist;
            y = oy + Math.sin(ang) * dist;
            alpha = 0.5 + c * 0.5;
            size = (1.6 + c * 1.4) * p.size;
            glow = c > 0.25;
          } else {
            x = orbX; y = orbY;
            glow = true;
          }
        } else if (state === "collapse") {
          const pull = easeIn(clamp(age / COLLAPSE));
          if (age < COLLAPSE) {
            x = mix(p.fromX, ox, pull); y = mix(p.fromY, oy, pull);
            glow = true;
          } else {
            const out = easeOut(clamp((age - COLLAPSE) / (RELEASE - COLLAPSE)));
            x = mix(ox, fieldX, out); y = mix(oy, fieldY, out);
            alpha = 0.55 + (1 - out) * 0.45;
            glow = out < 0.6;
          }
        } else if (state === "scatter") {
          const kick = 1 - Math.exp(-age * 5.5);
          const home = smooth(clamp((age - 0.25) / (RELEASE - 0.25)));
          x = mix(p.fromX + p.vx * kick, fieldX, home);
          y = mix(p.fromY + p.vy * kick, fieldY, home);
          alpha = 0.55 + (1 - home) * 0.45;
          glow = home < 0.7;
        }

        // dust reacts to the pointer and to pulses
        if (state === "field" || (state !== "orb" && !glow)) {
          if (cursor) {
            const dx = cursor.x - x, dy = cursor.y - y;
            const d = Math.hypot(dx, dy);
            if (d > 1 && d < 170) {
              const f = (1 - d / 170) * (1 - (now - cursor.at) / 1600);
              x += (dx / d * 10 - dy / d * 26) * f * (held ? 1.6 : 1);
              y += (dy / d * 10 + dx / d * 26) * f * (held ? 1.6 : 1);
            }
          }
          for (const wave of waves) {
            const wa = time - wave.at;
            const front = mix(R * 0.2, wave.to, easeOut(clamp(wa / wave.life)));
            const dx = x - wave.x, dy = y - wave.y;
            const d = Math.hypot(dx, dy) || 1;
            const band = Math.max(0, 1 - Math.abs(d - front) / 46) * (1 - wa / wave.life) * wave.power;
            x += dx / d * band * 24; y += dy / d * band * 24;
          }
        }

        p.px = p.x; p.py = p.y;
        p.x = x; p.y = y;
        p.alpha = alpha;
        p.draw = size;
        p.glow = glow;
        p.z = orbZ;
      }

      // ---- paint ----
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";

      const flash = state === "orb" && !still ? Math.exp(-(((age - CONVERGE) / 0.13) ** 2)) : 0;
      const live = state === "orb" ? (still ? 1 : smooth(clamp(age / CONVERGE))) : state === "collapse" ? 1 - clamp(age / (COLLAPSE + 0.2)) : state === "scatter" ? 1 - smooth(clamp(age / 0.5)) : 0;

      // ambient bloom behind the orb
      if (live > 0.01) {
        const haze = Math.max(S, R * 0.25) * 2.3;
        const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, haze);
        g.addColorStop(0, `rgba(110,90,255,${0.24 * live * (0.7 + energy * 0.3)})`);
        g.addColorStop(0.4, `rgba(60,110,255,${0.1 * live})`);
        g.addColorStop(1, "rgba(40,60,200,0)");
        ctx.fillStyle = g;
        ctx.fillRect(ox - haze, oy - haze, haze * 2, haze * 2);
      }

      // tendrils: wide violet glow, blue body, hot inner filament
      if (tendrilsOn) {
        const fade = plasma * clamp(bloom * 1.4);
        for (let pass = 0; pass < 3; pass++) {
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.lineWidth = (pass === 0 ? 9 : pass === 1 ? 2.8 : 0.95) * Math.max(0.7, unit);
          ctx.strokeStyle = pass === 0 ? "rgb(120,85,255)" : pass === 1 ? "rgb(80,140,255)" : "rgb(215,245,255)";
          const end = pass === 2 ? Math.round(SEGMENTS * 0.78) : SEGMENTS;
          for (const td of tendrils) {
            const pts = td.pts;
            const depth = (pts[SEGMENTS * 3 + 2] + 1) / 2;
            const lit = (0.35 + depth * 0.65) * td.weight * (1 + td.pull * 2.2);
            ctx.globalAlpha = clamp(fade * lit * (pass === 0 ? 0.1 : pass === 1 ? 0.25 : 0.48) * (0.75 + energy * 0.25));
            ctx.beginPath();
            ctx.moveTo(pts[0], pts[1]);
            const last = td.pull > 0.2 ? SEGMENTS : end;
            for (let i = 1; i <= last; i++) ctx.lineTo(pts[i * 3], pts[i * 3 + 1]);
            ctx.stroke();
          }
        }
        // crackle: a few bolts flicker while charging or reaching for a finger
        const bolts = Math.round(charge * 5 + attract * 2);
        if (bolts) {
          ctx.lineWidth = 1.1;
          ctx.strokeStyle = "rgb(225,248,255)";
          for (let b = 0; b < bolts; b++) {
            if (Math.random() < 0.45) continue;
            const angle = Math.random() * TAU;
            const len = S * (0.5 + Math.random() * 0.7);
            ctx.globalAlpha = 0.5 + Math.random() * 0.4;
            ctx.beginPath();
            ctx.moveTo(ox, oy);
            for (let s = 1; s <= 7; s++) {
              const t = s / 7;
              ctx.lineTo(ox + Math.cos(angle) * len * t + (Math.random() - 0.5) * S * 0.12, oy + Math.sin(angle) * len * t + (Math.random() - 0.5) * S * 0.12);
            }
            ctx.stroke();
          }
        }
        // ring guides
        if (rings > 0.02) {
          ctx.lineWidth = 1;
          ctx.strokeStyle = "rgb(120,200,255)";
          for (let r = 0; r < 3; r++) {
            ctx.globalAlpha = 0.16 * rings * plasma;
            ctx.beginPath();
            for (let s = 0; s <= 64; s++) {
              const a = (s / 64) * TAU, rr = 1.24 * (1 + rings * 0.22) * 1.0;
              let x0 = Math.cos(a) * rr, y0 = 0, z0 = Math.sin(a) * rr;
              const c = Math.cos(ringTilt[r]), s2 = Math.sin(ringTilt[r]);
              const y1 = y0 * c - z0 * s2; z0 = y0 * s2 + z0 * c; y0 = y1;
              project(x0, y0, z0, 0);
              if (s === 0) ctx.moveTo(projX, projY); else ctx.lineTo(projX, projY);
            }
            ctx.stroke();
          }
        }
      }

      // particle trails while they rush in or blast out
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgb(150,200,255)";
      ctx.globalAlpha = 0.24;
      ctx.beginPath();
      let trailCount = 0;
      for (const p of particles) {
        if (p.px === null || resized || (!p.glow && state === "field")) continue;
        const dx = p.x - p.px, dy = p.y - p.py;
        const m = dx * dx + dy * dy;
        if (m < 9 || m > 40000) continue;
        if (state === "orb" && age > CONVERGE) continue;
        ctx.moveTo(p.px - dx, p.py - dy);
        ctx.lineTo(p.x, p.y);
        if (++trailCount > 700) break;
      }
      ctx.stroke();

      // particles
      for (const p of particles) {
        const sprite = sprites[p.glow ? p.sprite : "blue"];
        let s, a;
        if (p.glow && state === "orb" && age >= CONVERGE * 0.9) {
          const depth = (p.z + 1) / 2;
          if (p.type === "wisp") { s = (6 + p.t * 17) * p.size * scale * unit; a = 0.13 + depth * 0.19; }
          else if (p.type === "shell") { s = (9 + p.size * 12) * scale * unit; a = 0.07 + depth * 0.1; }
          else { s = (2.4 + p.size * 2.6) * Math.max(0.75, unit); a = 0.3 + depth * 0.45; }
          a *= clamp(bloom * 1.3) * (0.8 + energy * 0.25);
        } else if (p.glow) {
          s = p.draw * 3.2; a = p.alpha * 0.8;
        } else {
          s = p.draw * 2.6; a = p.alpha * 0.7;
        }
        if (a < 0.01 || s < 0.5) continue;
        ctx.globalAlpha = clamp(a);
        ctx.drawImage(sprite, p.x - s / 2, p.y - s / 2, s, s);
      }

      // white-hot core
      const coreGrow = state === "orb" ? (still ? 1 : easeIn(clamp(age / CONVERGE))) : live;
      if (coreGrow > 0.01) {
        const pulse = 1 + Math.sin(time * 3.1) * 0.06 + Math.sin(time * 7.7) * 0.03;
        const core = R * scale * (0.07 + 0.2 * Math.max(bloom, coreGrow * 0.55)) * pulse * (1 + charge * 0.5 + nova * 0.8 + flash * 0.6);
        const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, core * 2.4);
        g.addColorStop(0, `rgba(255,255,255,${0.95 * coreGrow})`);
        g.addColorStop(0.18, `rgba(225,248,255,${0.85 * coreGrow})`);
        g.addColorStop(0.42, `rgba(120,190,255,${0.32 * coreGrow})`);
        g.addColorStop(1, "rgba(90,80,255,0)");
        ctx.globalAlpha = 1;
        ctx.fillStyle = g;
        ctx.fillRect(ox - core * 2.4, oy - core * 2.4, core * 4.8, core * 4.8);
      }

      // horizontal anamorphic flare
      const flare = (live * (0.5 + energy * 0.22) + flash * 1.4 + nova * 1.2) * (0.9 + Math.sin(time * 2.3) * 0.08);
      if (flare > 0.02) {
        const length = R * (2.1 + flare * 1.6);
        ctx.save();
        ctx.translate(ox, oy);
        ctx.scale(1, 0.035);
        let g = ctx.createRadialGradient(0, 0, 0, 0, 0, length);
        g.addColorStop(0, `rgba(255,255,255,${clamp(0.75 * flare)})`);
        g.addColorStop(0.07, `rgba(180,210,255,${clamp(0.5 * flare)})`);
        g.addColorStop(0.35, `rgba(125,95,255,${clamp(0.2 * flare)})`);
        g.addColorStop(1, "rgba(90,70,255,0)");
        ctx.globalAlpha = 1;
        ctx.fillStyle = g;
        ctx.fillRect(-length, -length, length * 2, length * 2);
        ctx.restore();
        ctx.save();
        ctx.translate(ox, oy);
        ctx.scale(1, 0.009);
        const thin = length * 0.7;
        g = ctx.createRadialGradient(0, 0, 0, 0, 0, thin);
        g.addColorStop(0, `rgba(255,255,255,${clamp(0.9 * flare)})`);
        g.addColorStop(0.3, `rgba(200,225,255,${clamp(0.35 * flare)})`);
        g.addColorStop(1, "rgba(150,170,255,0)");
        ctx.fillStyle = g;
        ctx.fillRect(-thin, -thin, thin * 2, thin * 2);
        ctx.restore();
      }

      // shockwaves
      for (let i = waves.length - 1; i >= 0; i--) {
        const wave = waves[i];
        const wa = time - wave.at;
        if (wa > wave.life || still) { waves.splice(i, 1); continue; }
        const t = wa / wave.life;
        const r = mix(R * 0.25, wave.to, easeOut(t));
        ctx.globalAlpha = (1 - t) * 0.4 * wave.power;
        ctx.lineWidth = 10 * (1 - t) + 1;
        ctx.strokeStyle = "rgb(110,120,255)";
        ctx.beginPath(); ctx.arc(wave.x, wave.y, r, 0, TAU); ctx.stroke();
        ctx.globalAlpha = (1 - t) * 0.6 * wave.power;
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = "rgb(220,245,255)";
        ctx.beginPath(); ctx.arc(wave.x, wave.y, r, 0, TAU); ctx.stroke();
      }

      // dormant seed: a faint spark so the stage always has a focus
      if (state === "field") {
        const seed = 0.35 + Math.sin(time * 1.7) * 0.15 + (held ? 0.4 : 0);
        const g = ctx.createRadialGradient(homeX, homeY, 0, homeX, homeY, R * 0.32);
        g.addColorStop(0, `rgba(220,240,255,${0.5 * seed})`);
        g.addColorStop(0.15, `rgba(120,150,255,${0.22 * seed})`);
        g.addColorStop(1, "rgba(90,80,255,0)");
        ctx.globalAlpha = 1;
        ctx.fillStyle = g;
        ctx.fillRect(homeX - R * 0.32, homeY - R * 0.32, R * 0.64, R * 0.64);
      }

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }

    const animation = observeCanvas(canvas, ctx, frame, { maxDpr: 1.5 });
    animationRef.current = animation;
    const focusObserver = new ResizeObserver(invalidateBounds);
    if (focusRef?.current) focusObserver.observe(focusRef.current);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointerup", onPointerUp, { passive: true });
    window.addEventListener("pointercancel", onPointerUp, { passive: true });
    return () => {
      animationRef.current = null;
      animation.dispose();
      focusObserver.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [control, focusRef]);

  useEffect(() => { animationRef.current?.invalidate(); }, [phase, gesture]);

  return <canvas ref={canvasRef} className="standby-particle-field" aria-hidden="true" />;
}
