const { contextBridge, ipcRenderer } = require("electron");

if (window.top === window) {
  contextBridge.exposeInMainWorld("auroraOllama", {
    request: (id, pathname, body) => ipcRenderer.invoke("aurora-ollama:request", id, pathname, body),
    cancel: (id) => ipcRenderer.send("aurora-ollama:cancel", id),
    subscribe(callback) {
      const onResponse = (_event, message) => callback(message);
      ipcRenderer.on("aurora-ollama:event", onResponse);
      return () => ipcRenderer.removeListener("aurora-ollama:event", onResponse);
    },
  });
  contextBridge.exposeInMainWorld("auroraReminders", {
    sync: (payload) => ipcRenderer.invoke("aurora-reminders:sync", payload),
    clear: () => ipcRenderer.invoke("aurora-reminders:clear"),
  });
}

if (process.platform === "win32" && window.top === window) {
  contextBridge.exposeInMainWorld("auroraTts", {
    speak: (text, voiceName) => ipcRenderer.invoke("aurora-tts:speak", text, voiceName),
    stop: () => ipcRenderer.send("aurora-tts:stop"),
  });
  contextBridge.exposeInMainWorld("auroraSpeech", {
    hasWhisper: () => ipcRenderer.invoke("aurora-whisper:available"),
    transcribe: (audio, mode) => ipcRenderer.invoke("aurora-whisper:transcribe", audio, mode),
    cancelTranscription: () => ipcRenderer.send("aurora-whisper:cancel"),
    start: (mode) => ipcRenderer.invoke("aurora-speech:start", mode),
    stop: () => ipcRenderer.send("aurora-speech:stop"),
    subscribe(callback) {
      const onSpeech = (_event, message) => callback(message);
      ipcRenderer.on("aurora-speech:event", onSpeech);
      return () => ipcRenderer.removeListener("aurora-speech:event", onSpeech);
    },
  });
}
