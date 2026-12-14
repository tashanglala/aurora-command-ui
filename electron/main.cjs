const { app, BrowserWindow, ipcMain, nativeImage } = require("electron");
const path = require("path");
const { pathToFileURL } = require("node:url");
const { createWindowsSpeech } = require("./windows-speech.cjs");
const { createWhisper } = require("./whisper.cjs");
const { identifyYouTubeEmbeds } = require("./youtube.cjs");
const { createOllamaBridge } = require("./ollama.cjs");
const { createReminderService } = require("./reminders.cjs");
const { createWindowsTts } = require("./tts.cjs");

let mainWindow;
const indexPath = path.join(__dirname, "../dist/index.html");
const desktopUrl = app.isPackaged ? pathToFileURL(indexPath).href : "http://127.0.0.1:5173/";
const windowsSpeech = createWindowsSpeech();
const ollama = createOllamaBridge();
const tts = createWindowsTts();
const whisper = createWhisper(app.isPackaged
  ? path.join(process.resourcesPath, "aurora-whisper")
  : path.join(__dirname, "../.aurora-whisper"));
let reminders;

ipcMain.handle("aurora-reminders:sync", (event, payload) => {
  if (!isDesktopFrame(event.sender, event.senderFrame)) throw new Error("Reminders are only available in the Aurora window.");
  reminders?.sync(payload);
  return true;
});

ipcMain.handle("aurora-reminders:clear", (event) => {
  if (!isDesktopFrame(event.sender, event.senderFrame)) throw new Error("Reminders are only available in the Aurora window.");
  reminders?.sync({ enabled: false, intervalMin: 0, tasks: [] });
  return true;
});

function isDesktopFrame(contents, frame) {
  return mainWindow && !mainWindow.isDestroyed() && contents === mainWindow.webContents &&
    !contents.isDestroyed() && frame && frame === contents.mainFrame && frame.url === desktopUrl;
}

ipcMain.handle("aurora-speech:start", (event, mode) => {
  const { sender, senderFrame } = event;
  if (!isDesktopFrame(sender, senderFrame)) throw new Error("Speech is only available in the Aurora window.");
  if (mode !== "wake" && mode !== "commands") throw new Error("Invalid speech mode.");

  windowsSpeech.start(mode, (message) => {
    if (isDesktopFrame(sender, senderFrame)) senderFrame.send("aurora-speech:event", message);
  });
});

ipcMain.on("aurora-speech:stop", (event) => {
  if (isDesktopFrame(event.sender, event.senderFrame)) windowsSpeech.stop();
});

ipcMain.handle("aurora-whisper:available", (event) => (
  Boolean(isDesktopFrame(event.sender, event.senderFrame)) && whisper.isAvailable()
));

ipcMain.handle("aurora-whisper:transcribe", (event, audio, mode) => {
  if (!isDesktopFrame(event.sender, event.senderFrame)) throw new Error("Speech is only available in the Aurora window.");
  if (mode !== "wake" && mode !== "commands") throw new Error("Invalid speech mode.");
  return whisper.transcribe(audio);
});

ipcMain.on("aurora-whisper:cancel", (event) => {
  if (isDesktopFrame(event.sender, event.senderFrame)) whisper.cancel();
});

ipcMain.handle("aurora-ollama:request", (event, id, pathname, body) => {
  const { sender, senderFrame } = event;
  if (!isDesktopFrame(sender, senderFrame)) throw new Error("Ollama is only available in the Aurora window.");
  return ollama.start(id, pathname, body, (message) => {
    if (!isDesktopFrame(sender, senderFrame)) return;
    try { senderFrame.send("aurora-ollama:event", message); } catch { ollama.cancel(id); }
  });
});

ipcMain.on("aurora-ollama:cancel", (event, id) => {
  if (isDesktopFrame(event.sender, event.senderFrame)) ollama.cancel(id);
});

ipcMain.handle("aurora-tts:speak", (event, text, voiceName) => {
  if (!isDesktopFrame(event.sender, event.senderFrame)) throw new Error("Speech is only available in the Aurora window.");
  return tts.speak(text, voiceName);
});

ipcMain.on("aurora-tts:stop", (event) => {
  if (isDesktopFrame(event.sender, event.senderFrame)) tts.stop();
});

function stopDesktopRequests() {
  windowsSpeech.stop();
  tts.stop();
  whisper.cancel();
  ollama.cancelAll();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#040812",
    // Do not show the packaged executable's unrelated default icon in the
    // Windows title bar. Aurora's identity is rendered by the dashboard UI.
    icon: nativeImage.createEmpty(),
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "preload.cjs"),
    },
  });

  mainWindow.webContents.on("did-start-navigation", (_event, _url, isInPlace, isMainFrame) => {
    if (isMainFrame && !isInPlace) stopDesktopRequests();
  });
  mainWindow.webContents.on("render-process-gone", stopDesktopRequests);
  mainWindow.on("closed", () => {
    stopDesktopRequests();
    mainWindow = undefined;
  });

  if (app.isPackaged) {
    identifyYouTubeEmbeds(mainWindow.webContents, desktopUrl);
    mainWindow.loadFile(indexPath);
  } else {
    mainWindow.loadURL(desktopUrl);
  }
}

app.whenReady().then(() => {
  reminders = createReminderService(app.getPath("userData"));
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => { reminders?.stop(); stopDesktopRequests(); });
