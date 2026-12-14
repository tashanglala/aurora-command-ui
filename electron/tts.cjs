const { spawn } = require("node:child_process");

function createWindowsTts() {
  let active;
  const stop = () => {
    if (active && !active.killed) active.kill();
    active = undefined;
  };
  const speak = (text, voiceName = "") => new Promise((resolve, reject) => {
    stop();
    const encodedText = Buffer.from(String(text || "").slice(0, 12000), "utf8").toString("base64");
    const encodedVoice = Buffer.from(String(voiceName || "").slice(0, 160), "utf8").toString("base64");
    const script = "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Speech; $text=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('" + encodedText + "')); $voice=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('" + encodedVoice + "')); $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; if($voice){try{$s.SelectVoice($voice)}catch{}}; $s.Rate=0; $s.Volume=100; $s.Speak($text); $s.Dispose()";
    const encodedScript = Buffer.from(script, "utf16le").toString("base64");
    const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encodedScript], { windowsHide: true });
    active = child;
    let error = "";
    child.stderr.on("data", (chunk) => { error += chunk.toString(); });
    child.once("error", (cause) => { if (active === child) active = undefined; reject(cause); });
    child.once("close", (code) => {
      if (active === child) active = undefined;
      if (code === 0) resolve(true); else reject(new Error(error.trim() || `Windows speech exited with code ${code}.`));
    });
  });
  return { speak, stop };
}

module.exports = { createWindowsTts };
