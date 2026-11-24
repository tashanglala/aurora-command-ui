// Prepares hand tracking so it runs offline. Runs automatically before `npm run web` / `npm run dev`
// (see "preweb" and "predev" in package.json). Safe to run any time: it never blocks the app from starting.
import { cpSync, mkdirSync, existsSync, writeFileSync, readdirSync } from "node:fs";

const out = "public/mediapipe";
const wasmSrc = "node_modules/@mediapipe/tasks-vision/wasm";
const modelUrl = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

try {
  if (!existsSync(wasmSrc)) {
    console.warn("[hand] @mediapipe/tasks-vision is not installed. Run: npm install @mediapipe/tasks-vision");
  } else {
    mkdirSync(out, { recursive: true });
    cpSync(wasmSrc, `${out}/wasm`, { recursive: true });
    console.log("[hand] engine files ready:", readdirSync(`${out}/wasm`).join(", "));
    const model = `${out}/hand_landmarker.task`;
    if (existsSync(model)) console.log("[hand] model ready");
    else {
      const res = await fetch(modelUrl);
      if (!res.ok) throw new Error(`model download failed (${res.status})`);
      writeFileSync(model, Buffer.from(await res.arrayBuffer()));
      console.log("[hand] model downloaded");
    }
  }
} catch (error) {
  console.warn("[hand] setup skipped:", error.message);
}
