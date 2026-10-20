# AURORA AI — Focus Command Center

A JARVIS-inspired desktop **UI prototype** built with Electron, React, and Vite. Aurora starts in a quiet standby state as a floating circle. The intelligence dashboard wakes only after the phrase: **“Aurora, wake up. I’m here.”**

## Requirements
- Windows 10 or 11
- Node.js 20.19+ or 22.12+ recommended (modern LTS)
- VS Code

## Start in VS Code
1. Extract the ZIP.
2. Open the `aurora-command-ui` folder in VS Code.
3. Open **Terminal > New Terminal**.
4. Run `npm install`.
5. Run `npm run dev`.
6. Electron opens automatically. Leave the terminal running while using it.

### Browser-only preview
Run `npm run web`, then open http://127.0.0.1:5173 .

### Build frontend
Run `npm run build`. The built frontend goes to `dist/`. This does **not** create a Windows installer.

## What works
- Floating Aurora standby orb that listens for the wake phrase
- Original-style intelligence overview after Aurora wakes
- Planner drawer to add, complete, or delete tasks, deadlines, and goals
- Task data is saved with browser/Electron `localStorage`
- Aurora flashes task and deadline answers only after a question or command
- Typed-command fallback plus optional experimental browser speech recognition

## Wake and commands to try
- `Aurora, wake up. I’m here.`
- `What is my deadline now?`
- `What should I do next?`
- `Show my open tasks`
- `Standby` to return to the floating Aurora screen
- `clear` to hide the current answer

## Not yet connected
- Real AI/LLM responses (the command parser uses local task data and transparent demo rules)
- System calendar sync, background reminders, or Windows installer
- Guaranteed microphone recognition in Electron or offline

## Privacy and safety
The app does not read your project folders, call Ollama, or upload your files. It does load the Google Fonts stylesheet if online. You can remove the `@import` at the top of `src/styles.css` to avoid this network request and use system fonts.

## Files
- `electron/main.cjs` — Electron window
- `src/main.jsx` — command behavior, local task state, and voice-input fallback
- `src/styles.css` — standby orb, original-style dashboard, planner drawer, and response animations
- `index.html` — Vite entry point

## Next development phases
1. Replace localStorage with SQLite via secure Electron IPC.
2. Add an optional Ollama service and streaming responses.
3. Add opt-in project folder selection with file size limits, secret filtering, and explicit user consent.
4. Add a local voice engine with selectable professional female voices and offline STT.
5. Add scheduled Windows notifications, calendar, and weekly reports.
