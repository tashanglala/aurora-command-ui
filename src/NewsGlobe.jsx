// AURORA news globe: a rotating dotted Earth with cyber-attack arcs, pulsing city nodes and a scan line.
// Drawn on a canvas, fully local, no map files (the continents are coarse outlines rasterised at start).
import React, { useEffect, useRef } from "react";
import { observeCanvas } from "./observeCanvas.js";

const TAU = Math.PI * 2, D = Math.PI / 180;
const COS_TILT = Math.cos(0.4);
const SIN_TILT = Math.sin(0.4);
const rnd = (a, b) => a + Math.random() * (b - a);
// [longitude, latitude] outlines, deliberately rough
const LAND = [
  [[-168,66],[-162,70],[-140,70],[-125,70],[-95,72],[-82,70],[-70,62],[-62,58],[-55,50],[-67,45],[-70,42],[-76,36],[-81,31],[-80,25],[-83,29],[-90,30],[-97,26],[-97,21],[-92,18],[-88,21],[-87,15],[-83,10],[-80,8],[-85,11],[-92,15],[-105,20],[-110,24],[-112,30],[-117,32],[-121,35],[-124,42],[-124,48],[-130,54],[-140,60],[-150,60],[-160,58],[-165,62]],
  [[-55,60],[-45,60],[-20,70],[-20,82],[-40,83],[-60,82],[-72,78],[-58,70]],
  [[-80,10],[-72,12],[-62,10],[-52,5],[-50,0],[-35,-6],[-38,-14],[-41,-22],[-48,-26],[-53,-34],[-58,-39],[-65,-42],[-68,-52],[-72,-54],[-75,-48],[-73,-38],[-71,-28],[-70,-18],[-76,-14],[-81,-5],[-80,0],[-77,6]],
  [[-10,36],[-9,43],[-2,44],[-5,48],[2,51],[8,54],[10,57],[8,60],[5,62],[12,66],[20,70],[30,71],[32,66],[28,60],[30,55],[28,47],[36,45],[28,41],[22,37],[16,38],[12,44],[3,43],[-2,37]],
  [[-17,21],[-16,28],[-6,36],[10,37],[20,33],[32,31],[34,28],[43,12],[51,12],[44,2],[40,-10],[35,-24],[27,-34],[18,-34],[13,-24],[12,-6],[9,4],[-8,4],[-16,12]],
  [[30,71],[60,70],[80,73],[110,77],[140,72],[170,70],[180,66],[160,60],[155,50],[142,46],[135,35],[128,35],[122,40],[121,30],[120,22],[108,20],[106,10],[100,13],[104,2],[98,8],[92,22],[88,22],[80,14],[77,8],[73,18],[67,25],[58,25],[57,20],[52,16],[44,12],[36,28],[34,32],[36,36],[28,41],[36,45],[40,52],[50,52],[55,60],[40,66]],
  [[95,5],[105,-6],[115,-8],[120,-9],[110,-2],[102,2]], [[109,2],[118,7],[119,0],[115,-4],[110,-3]],
  [[130,32],[140,36],[142,44],[140,41],[135,34]], [[113,-22],[122,-18],[130,-12],[137,-12],[142,-11],[146,-19],[153,-26],[150,-37],[141,-38],[131,-31],[115,-34]],
  [[-5,50],[1,51],[-2,56],[-6,58],[-5,54]], [[44,-25],[50,-15],[47,-13],[43,-20]],
];
const CITIES = [[40.7,-74],[51.5,-0.1],[50,8.7],[55.7,37.6],[39.9,116.4],[35.7,139.7],[1.3,103.8],[-33.9,151.2],[-23.5,-46.6],[19,72.8],[6.5,3.4],[25.2,55.3],[34,-118],[-26,28],[37.5,127]];

const inside = (lon, lat, poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const vec = (lat, lon) => [Math.cos(lat * D) * Math.sin(lon * D), -Math.sin(lat * D), Math.cos(lat * D) * Math.cos(lon * D)];

function build() {
  const land = [], sea = [];
  for (let lat = -80; lat <= 84; lat += 3) {
    const step = 3 / Math.max(0.2, Math.cos(lat * D));
    for (let lon = -180; lon < 180; lon += step) (LAND.some((p) => inside(lon, lat, p)) ? land : sea).push(vec(lat, lon));
  }
  return { land, sea: sea.filter((_, i) => i % 3 === 0), cities: CITIES.map(([la, lo]) => vec(la, lo)) };
}

let globePoints;

export default function NewsGlobe({ active = -1, busy = false }) {
  const ref = useRef(null);
  const animationRef = useRef(null);
  const live = useRef({ active, busy, burst: 0 });
  useEffect(() => {
    live.current.busy = busy;
    if (active !== live.current.active) live.current.burst = 3;
    live.current.active = active;
    animationRef.current?.invalidate();
  }, [active, busy]);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!ctx) return;
    const G = globePoints ??= build();
    const st = { spin: 0, arcs: [], rip: [] };
    let aura;
    let auraWidth = 0;
    let auraHeight = 0;
    let auraRatio = 0;
    const spawn = () => {
      const a = Math.floor(rnd(0, G.cities.length)); let b = Math.floor(rnd(0, G.cities.length)); if (b === a) b = (b + 1) % G.cities.length;
      st.arcs.push({ a, b, s: 0, v: rnd(0.22, 0.45), c: Math.random() < 0.7 ? "255,95,75" : "90,235,255" });
    };

    const frame = ({ width, height, ratio, time: t, dt, still }) => {
      const L = live.current;
      st.spin += dt * (L.busy ? 0.9 : 0.3);
      const cx = width / 2, cy = height / 2, R = Math.min(width, height) * 0.4;
      const cos = Math.cos(st.spin), sin = Math.sin(st.spin);
      const P = ([x, y, z]) => {
        const rx = x * cos + z * sin;
        const rz = -x * sin + z * cos;
        return { x: cx + rx * R, y: cy + (y * COS_TILT - rz * SIN_TILT) * R, z: y * SIN_TILT + rz * COS_TILT };
      };
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";

      if (width !== auraWidth || height !== auraHeight || ratio !== auraRatio) {
        aura = ctx.createRadialGradient(cx, cy, R * 0.85, cx, cy, R * 1.35);
        aura.addColorStop(0, "rgba(60,170,255,.3)");
        aura.addColorStop(1, "rgba(30,80,255,0)");
        auraWidth = width;
        auraHeight = height;
        auraRatio = ratio;
      }
      ctx.fillStyle = aura; ctx.beginPath(); ctx.arc(cx, cy, R * 1.35, 0, TAU); ctx.fill();

      for (const v of G.sea) { const q = P(v); if (q.z > 0) { ctx.fillStyle = `rgba(60,120,200,${0.1 + q.z * 0.12})`; ctx.fillRect(q.x, q.y, 1.2, 1.2); } }
      for (const v of G.land) {
        const q = P(v);
        ctx.fillStyle = q.z > 0 ? `rgba(${90 + q.z * 80},${210 + q.z * 40},255,${0.35 + q.z * 0.6})` : "rgba(80,150,255,.07)";
        const s = q.z > 0 ? 1.3 + q.z * 1.3 : 1; ctx.fillRect(q.x - s / 2, q.y - s / 2, s, s);
      }
      // scan line sweeping north to south
      const scanLat = Math.sin(t * 0.6) * 70;
      ctx.strokeStyle = "rgba(110,235,255,.5)"; ctx.lineWidth = 1.2; ctx.beginPath(); let pen = false;
      for (let lon = -180; lon <= 180; lon += 4) { const q = P(vec(scanLat, lon)); if (q.z > 0) { pen ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); pen = true; } else pen = false; }
      ctx.stroke();

      // city nodes
      G.cities.forEach((v, i) => { const q = P(v); if (q.z > 0.05) { const k = 0.5 + 0.5 * Math.sin(t * 2 + i); ctx.fillStyle = "rgba(255,255,255,.95)"; ctx.beginPath(); ctx.arc(q.x, q.y, 2.2, 0, TAU); ctx.fill(); ctx.strokeStyle = `rgba(110,235,255,${0.5 * k})`; ctx.beginPath(); ctx.arc(q.x, q.y, 4 + k * 5, 0, TAU); ctx.stroke(); } });

      // cyber-attack arcs
      if (!still && st.arcs.length < (L.busy ? 9 : 6) && Math.random() < 1 - 0.95 ** (dt * 60)) spawn();
      for (; !still && L.burst > 0; L.burst -= 1) spawn();
      st.arcs = st.arcs.filter((a) => { a.s += dt * a.v; if (a.s >= 1.35) return false; if (a.s >= 1 && !a.hit) { a.hit = true; st.rip.push({ i: a.b, age: 0, c: a.c }); } return true; });
      for (const a of st.arcs) {
        const A = G.cities[a.a], B = G.cities[a.b], dot = Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])), om = Math.acos(dot) || 0.01, so = Math.sin(om);
        const at = (s) => { const k1 = Math.sin((1 - s) * om) / so, k2 = Math.sin(s * om) / so, lift = 1 + Math.sin(Math.PI * s) * 0.3 * (om / Math.PI) * 1.6; return P([(A[0] * k1 + B[0] * k2) * lift, (A[1] * k1 + B[1] * k2) * lift, (A[2] * k1 + B[2] * k2) * lift]); };
        const end = Math.min(1, a.s), start = Math.max(0, end - 0.4); let prev = at(start);
        for (let j = 1; j <= 22; j++) {
          const s = start + ((end - start) * j) / 22, q = at(s);
          if (q.z > -0.1 && prev.z > -0.1) { ctx.strokeStyle = `rgba(${a.c},${(j / 22) * 0.85})`; ctx.lineWidth = 1.2 + (j / 22) * 1.6; ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(q.x, q.y); ctx.stroke(); }
          prev = q;
        }
        if (a.s < 1 && prev.z > -0.1) { ctx.fillStyle = `rgba(${a.c},.35)`; ctx.beginPath(); ctx.arc(prev.x, prev.y, 7, 0, TAU); ctx.fill(); ctx.fillStyle = "rgba(255,255,255,1)"; ctx.beginPath(); ctx.arc(prev.x, prev.y, 2.4, 0, TAU); ctx.fill(); }
      }
      st.rip = st.rip.filter((r) => { r.age += dt; if (r.age > 1.1) return false; const q = P(G.cities[r.i]); if (q.z > 0) { ctx.strokeStyle = `rgba(${r.c},${1 - r.age / 1.1})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(q.x, q.y, 4 + r.age * 26, 0, TAU); ctx.stroke(); } return true; });

      // rim and a dashed rotating ring
      ctx.strokeStyle = "rgba(130,225,255,.55)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();
      ctx.setLineDash([R * 0.25, R * 0.12, R * 0.04, R * 0.12]); ctx.lineDashOffset = -t * R * 0.15; ctx.strokeStyle = "rgba(120,170,255,.4)";
      ctx.beginPath(); ctx.arc(cx, cy, R * 1.12, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.globalCompositeOperation = "source-over";
    };
    const animation = observeCanvas(canvas, ctx, frame, { maxDpr: 1.5, maxFps: 30 });
    animationRef.current = animation;
    return () => {
      animationRef.current = null;
      animation.dispose();
    };
  }, []);

  return <canvas ref={ref} className="news-canvas" aria-hidden="true" />;
}
