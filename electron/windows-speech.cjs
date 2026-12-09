const { spawn } = require("node:child_process");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { createInterface } = require("node:readline");

const workerPath = path.join(__dirname, "windows-speech.ps1");
const errorCodes = new Set(["audio-capture", "language-not-supported", "service-not-allowed"]);

function createWindowsSpeech() {
  let active;

  function start(mode, emit) {
    if (active?.mode === mode) return;
    stop();

    let child;
    try {
      const script = readFileSync(workerPath, "utf8");
      const command = `& {${script}\n} -ParentProcessId ${process.pid} -Mode ${mode}`;
      const encoded = Buffer.from(command, "utf16le").toString("base64");
      const powershell = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
      child = spawn(powershell, ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], {
        windowsHide: true,
        stdio: ["ignore", "pipe", "ignore"],
      });
    } catch {
      emit({ type: "error", error: "service-not-allowed" });
      emit({ type: "end" });
      return;
    }

    const output = createInterface({ input: child.stdout, crlfDelay: Infinity });
    const worker = { child, output, mode, failed: false };
    active = worker;

    function finish(error) {
      if (active !== worker) return;
      active = undefined;
      output.close();
      if (error && !worker.failed) emit({ type: "error", error: "service-not-allowed" });
      emit({ type: "end" });
    }

    output.on("line", (line) => {
      if (active !== worker) return;
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        return;
      }
      if (message?.type === "start") emit({ type: "start" });
      if (message?.type === "speech") emit({ type: "speech" });
      if (message?.type === "unrecognized") {
        const text = typeof message.text === "string" ? message.text.trim().slice(0, 240) : "";
        emit({ type: "unrecognized", text });
      }
      if (message?.type === "result" && typeof message.text === "string" && message.text.trim()) {
        emit({ type: "result", text: message.text, isFinal: true });
      }
      if (message?.type === "error" && errorCodes.has(message.error)) {
        worker.failed = true;
        emit({ type: "error", error: message.error });
      }
    });
    child.once("error", () => finish(true));
    child.once("close", (code) => finish(code !== 0));
  }

  function stop() {
    if (!active) return;
    const { child, output } = active;
    active = undefined;
    output.close();
    child.kill();
  }

  return { start, stop };
}

module.exports = { createWindowsSpeech };
