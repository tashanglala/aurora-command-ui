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

/**
 * 21 landmarks -> everything the orb needs, all mirrored like a mirror:
 *   open / pinch / x, y (palm) / px, py (pinch point)           (original trigger values)
 *   pose    "open" | "flat" | "fist" | "point" | "other"       (which shape the orb should take)
 *   spread  0 fingers together .. 1 fingers fanned wide
 *   roll    hand rotation in the image plane (radians, 0 = fingers up)
 *   yaw/pitch  how far the palm is tilted away from the camera (radians)
 *   size    hand size in the image (bigger = closer to the camera)
 */
export function readHand(lm) {
  const size = dist(lm[0], lm[9]) || 0.1;
  const tips = [8, 12, 16, 20], knuckles = [6, 10, 14, 18];
  const up = tips.map((tip, i) => dist(lm[tip], lm[0]) > dist(lm[knuckles[i]], lm[0]) * 1.15);
  const extended = up.filter(Boolean).length;
  const pinch = Math.min(1, dist(lm[4], lm[8]) / (size * 1.2));

  // Gap between neighbouring fingertips, relative to palm length.
  const gap = (dist(lm[8], lm[12]) + dist(lm[12], lm[16]) + dist(lm[16], lm[20])) / 3 / size;
  const spread = Math.min(1, Math.max(0, (gap - 0.22) / 0.30));

  const together = extended === 4 && spread < 0.3;
  const fist = extended === 0;
  const point = up[0] && !up[1] && !up[2] && !up[3];
  const pose = together ? "flat" : extended === 4 ? "open" : fist ? "fist" : point ? "point" : "other";

  // Palm normal from wrist -> index knuckle and wrist -> pinky knuckle (x mirrored like the picture).
  const a = [-(lm[5].x - lm[0].x), lm[5].y - lm[0].y, lm[5].z - lm[0].z];
  const b = [-(lm[17].x - lm[0].x), lm[17].y - lm[0].y, lm[17].z - lm[0].z];
  let nx = a[1] * b[2] - a[2] * b[1], ny = a[2] * b[0] - a[0] * b[2], nz = a[0] * b[1] - a[1] * b[0];
  if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
  const nzAbs = Math.max(nz, 1e-4);
  const yaw = Math.atan2(nx, nzAbs), pitch = Math.atan2(ny, nzAbs);
  const roll = Math.atan2(-(lm[9].x - lm[0].x), -(lm[9].y - lm[0].y));

  return {
    open: extended === 4 && (pinch > 0.35 || together), pinch, pose, spread, roll, yaw, pitch, size,
    x: 1 - lm[9].x, y: lm[9].y, px: 1 - (lm[4].x + lm[8].x) / 2, py: (lm[4].y + lm[8].y) / 2,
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
      onFrame(landmarks ? { present: true, ...readHand(landmarks) } : { present: false });
    }
    if (!stopped) raf = requestAnimationFrame(loop);
  };
  loop();
  return stop;
}
