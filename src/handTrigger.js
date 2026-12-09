// AURORA hand trigger: reads your hand through the webcam (MediaPipe Hand Landmarker).
// Fully local: video is processed on this computer, never recorded or uploaded.
// The engine and model are served from /public/mediapipe. Create them once with:  node scripts/setup-hand.mjs

const BASE = import.meta.env.BASE_URL;
const WASM = `${BASE}mediapipe/wasm`;
const MODEL = `${BASE}mediapipe/hand_landmarker.task`;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const probe = async (url, signal) => {
  try {
    const r = await fetch(url, { signal }), type = r.headers.get("content-type") || "";
    return r.ok && !type.includes("text/html") ? "" : `${url} -> ${r.ok ? "the server sent a web page instead of the file" : `HTTP ${r.status}`}`;
  } catch { return `${url} -> could not be reached`; }
};
const fail = (code, message) => Object.assign(new Error(message), { code });

const clamp01 = (value) => Math.min(1, Math.max(0, value));

/** 21 landmarks -> mirrored hand pose data used by the orb renderer. */
export function readHand(lm, aspect = 4 / 3) {
  const size = dist(lm[0], lm[9]) || 0.1;
  const tips = [8, 12, 16, 20], knuckles = [6, 10, 14, 18];
  const fingers = tips.map((tip, i) => dist(lm[tip], lm[0]) > dist(lm[knuckles[i]], lm[0]) * 1.15);
  const extended = fingers.filter(Boolean).length;
  const pinch = Math.min(1, dist(lm[4], lm[8]) / (size * 1.2));
  const sq = (a, b) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);
  const palmLength = sq(lm[0], lm[9]) || 0.001;
  const knuckleWidth = sq(lm[5], lm[17]) || 0.001;
  const flat = clamp01((1.25 - palmLength / knuckleWidth) / 0.7);
  const roll = Math.atan2(-(lm[9].x - lm[0].x) * aspect, -(lm[9].y - lm[0].y));
  const spread = clamp01((sq(lm[8], lm[20]) / knuckleWidth - 1.1) / 1.1);
  return {
    open: extended === 4 && pinch > 0.35, pinch,
    x: 1 - lm[9].x, y: lm[9].y,
    px: 1 - (lm[4].x + lm[8].x) / 2, py: (lm[4].y + lm[8].y) / 2,
    fist: extended === 0,
    point: fingers[0] && !fingers[1] && !fingers[2] && !fingers[3],
    peace: fingers[0] && fingers[1] && !fingers[2] && !fingers[3],
    flat, roll, size: palmLength, spread,
    tipX: 1 - lm[8].x, tipY: lm[8].y,
  };
}

/** Starts the camera and calls onFrame({ present, ... }) every video frame. Returns stop(). Throws errors with a readable message. */
export async function startHandTracking(video, onFrame, { signal } = {}) {
  signal?.throwIfAborted();
  let vision;
  try { vision = await import("@mediapipe/tasks-vision"); }
  catch { throw fail("engine", "Hand engine not installed. Run: npm install @mediapipe/tasks-vision"); }
  signal?.throwIfAborted();

  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" }, audio: false }); }
  catch (e) {
    signal?.throwIfAborted();
    throw fail("camera", e.name === "NotAllowedError" ? "Camera access was blocked. Allow it from the camera icon in the address bar."
      : e.name === "NotFoundError" ? "No camera was found."
      : e.name === "NotReadableError" ? "The camera is busy. Close other tabs or apps using it, then try again."
      : `Camera error: ${e.name || e}`);
  }

  let landmarker;
  let raf = 0, lastTime = -1, stopped = false;
  function stop() {
    if (!stopped) {
      stopped = true;
      cancelAnimationFrame(raf);
      signal?.removeEventListener("abort", stop);
      if (video.srcObject === stream) video.srcObject = null;
      stream.getTracks().forEach((track) => track.stop());
    }
    // An in-flight initialization can resolve after the stream has already stopped.
    const detector = landmarker;
    landmarker = null;
    detector?.close();
  }
  signal?.addEventListener("abort", stop, { once: true });
  try {
    signal?.throwIfAborted();
    const files = await vision.FilesetResolver.forVisionTasks(WASM);
    signal?.throwIfAborted();
    const make = (delegate) => vision.HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: "VIDEO", numHands: 1 });
    try { landmarker = await make("GPU"); } catch {
      signal?.throwIfAborted();
      landmarker = await make("CPU");
    }
    signal?.throwIfAborted();
    video.srcObject = stream;
    await video.play();
    signal?.throwIfAborted();
  } catch (e) {
    stop();
    signal?.throwIfAborted();
    // Only after a real failure, check which file the server cannot find.
    const bad = (await probe(`${WASM}/vision_wasm_internal.js`, signal)) || (await probe(MODEL, signal));
    signal?.throwIfAborted();
    if (bad) throw fail("files", `Hand files not found: ${bad}. Stop the server, run node scripts/setup-hand.mjs, start npm run web again, then reload.`);
    throw fail("engine", `Hand tracking engine failed: ${e?.message || e}`);
  }

  const loop = () => {
    if (stopped) return;
    if (video.readyState >= 2 && video.currentTime !== lastTime) {
      lastTime = video.currentTime;
      const landmarks = landmarker.detectForVideo(video, performance.now()).landmarks?.[0];
      onFrame(landmarks ? { present: true, ...readHand(landmarks, video.videoWidth / video.videoHeight || 4 / 3) } : { present: false });
    }
    if (!stopped) raf = requestAnimationFrame(loop);
  };
  loop();
  return stop;
}
