const { spawn } = require("node:child_process");
const { existsSync } = require("node:fs");
const { availableParallelism } = require("node:os");
const path = require("node:path");

const WAV_HEADER_BYTES = 44;
const SAMPLES_PER_SECOND = 16000;
const MAX_AUDIO_BYTES = SAMPLES_PER_SECOND * 2 * 12;
const MAX_OUTPUT_BYTES = 8192;

function validateWave(wave) {
  if (!(wave instanceof ArrayBuffer) || wave.byteLength < WAV_HEADER_BYTES + 2 ||
      wave.byteLength > WAV_HEADER_BYTES + MAX_AUDIO_BYTES) {
    throw new Error("Invalid microphone audio length.");
  }
  const bytes = Buffer.from(wave);
  const sampleBytes = bytes.length - WAV_HEADER_BYTES;
  if (sampleBytes % 2 || bytes.toString("ascii", 0, 4) !== "RIFF" ||
      bytes.readUInt32LE(4) !== bytes.length - 8 || bytes.toString("ascii", 8, 16) !== "WAVEfmt " ||
      bytes.readUInt32LE(16) !== 16 || bytes.readUInt16LE(20) !== 1 || bytes.readUInt16LE(22) !== 1 ||
      bytes.readUInt32LE(24) !== SAMPLES_PER_SECOND || bytes.readUInt32LE(28) !== SAMPLES_PER_SECOND * 2 ||
      bytes.readUInt16LE(32) !== 2 || bytes.readUInt16LE(34) !== 16 ||
      bytes.toString("ascii", 36, 40) !== "data" || bytes.readUInt32LE(40) !== sampleBytes) {
    throw new Error("Expected a 16 kHz mono PCM microphone clip.");
  }
  return bytes;
}

function createWhisper(runtimePath) {
  const executable = path.join(runtimePath, "whisper-cli.exe");
  const model = path.join(runtimePath, "ggml-base.en-q5_1.bin");
  const threads = String(Math.max(1, Math.min(availableParallelism() - 1, 4)));
  let active;

  function isAvailable() {
    return process.platform === "win32" && existsSync(executable) && existsSync(model);
  }

  async function transcribe(wave) {
    const pcm = validateWave(wave);
    if (!isAvailable()) throw new Error("The local speech model isn't installed.");
    if (active) throw new Error("Local speech recognition is already running.");

    return new Promise((resolve, reject) => {
      const child = spawn(executable, [
        "-m", model, "-f", "-", "-of", "aurora-stdin",
        "-l", "en", "-ng", "-nt", "-np", "-t", threads,
      ], {
        cwd: runtimePath,
        windowsHide: true,
        stdio: ["pipe", "pipe", "ignore"],
      });
      active = child;

      let output = "";
      let failure;
      const timeout = setTimeout(() => {
        failure = new Error("Local speech recognition timed out.");
        child.kill();
      }, 16000);
      const finish = () => {
        clearTimeout(timeout);
        if (active === child) active = undefined;
      };

      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk) => {
        output += chunk;
        if (output.length > MAX_OUTPUT_BYTES) {
          failure = new Error("Local speech recognition returned too much text.");
          child.kill();
        }
      });
      child.stdin.on("error", (error) => { failure ||= error; });
      child.once("error", (error) => {
        finish();
        reject(error);
      });
      child.once("close", (code) => {
        finish();
        if (failure || code !== 0) {
          reject(failure || new Error("Local speech recognition stopped."));
          return;
        }
        const text = output
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line && !/^\[[^\[\]]+\]$/.test(line) && !/^\([^()]+\)$/.test(line))
          .join(" ");
        resolve(text);
      });
      child.stdin.end(pcm);
    });
  }

  function cancel() {
    const child = active;
    active = undefined;
    child?.kill();
  }

  return { isAvailable, transcribe, cancel };
}

module.exports = { createWhisper, validateWave };
