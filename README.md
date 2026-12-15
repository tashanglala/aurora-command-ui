<div align="center">

# AURORA<span style="color:#45d9fa">.</span>

### Focus command center for the work in front of you

Aurora is a Windows desktop companion built with Electron, React, and Vite. It combines a voice-controlled command center, a gesture-driven particle orb, a planner, a Second Brain, and GitHub focus tools in one local workspace.

<a href="#run-locally">Run locally</a> · <a href="#what-aurora-does">What it does</a> · <a href="docs/aurora-project-workspace.md">Developer guide</a>

<br />

<img src="docs/aurora-readme-hero.svg" alt="Aurora particle orb and focus command center" width="100%" />

<br />

![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-071522?style=flat-square&logo=windows&logoColor=7de7ff)
![React](https://img.shields.io/badge/React-18-071522?style=flat-square&logo=react&logoColor=7de7ff)
![Vite](https://img.shields.io/badge/Vite-6-071522?style=flat-square&logo=vite&logoColor=7de7ff)
![Electron](https://img.shields.io/badge/Electron-desktop-071522?style=flat-square&logo=electron&logoColor=7de7ff)
![Tests](https://img.shields.io/badge/tests-29%20passing-071522?style=flat-square&logo=checkmarx&logoColor=72ebcf)

</div>

## What Aurora does

| Area | What is here |
| --- | --- |
| Particle orb | Open palm forms a sphere; flat hand forms a disc; fist compresses the core; pointing hand forms a ring; pinch scatters the particles. |
| Voice | Wake phrase recognition, live transcript feedback, local Whisper when installed, Windows speech fallback, browser fallback, and typed commands. |
| Focus | Tasks, deadlines, study sessions, progress, and a GitHub next step you can add to the planner. |
| Second Brain | Notes, reusable skills, linked entries, graph navigation, Markdown import, and context handoff to another AI. |
| GitHub | Public activity comparison, repository focus suggestions, project import into Second Brain, and optional read-only private repository access. |
| News and study | Numbered cyber and technology headlines, follow-up details by number, YouTube study sessions, pace, and streak tracking. |

## Run locally

### Requirements

- Windows 10 or 11
- Node.js 20.19+ or 22.12+
- VS Code recommended

### Start the desktop app

```powershell
npm install
npm run dev
```

Electron opens automatically. Leave the terminal running while you use the development app.

### Browser-only preview

```powershell
npm run web
```

Then open `http://127.0.0.1:5173/` in a normal browser. The ChatGPT in-app browser cannot access Windows localhost servers.

### Build the frontend

```powershell
npm run build
```

This creates `dist/`, the frontend used by the desktop shell.

To create the Windows app files:

```bash
npm run dist:win
```

The generated files are written to `release/` (ignored by Git):

- `Aurora-AI-Portable-1.0.0-x64.exe` — launch directly without installing.
- `Aurora-AI-Installer-1.0.0-x64.exe` — optional installer target when NSIS packaging is available.

The portable app is the simplest way to keep Aurora on a laptop. It does not require Vercel or a browser tab.

## Voice setup

Enable the microphone, then say:

> Aurora, I’m here, wake up.

Aurora displays the words it heard, so a missed wake phrase is visible instead of silent. The desktop build uses local Whisper when `.aurora-whisper/` contains the ignored Whisper runtime and model. Without Whisper, it falls back to the Windows English speech recognizer. Spoken answers use the native Windows Speech API in the installed app (with browser speech as a web-preview fallback). Use **Projects & links → Test audio** to verify the output device before relying on wake phrases. Typed wake phrases remain available.

## Orb gestures

- **Open palm** — gathers particles into the orb.
- **Flat hand** — flattens the orb into a disc.
- **Fist** — compresses the energy core.
- **One finger** — forms the orbital ring.
- **Pinch** — scatters the particles back into the field.

Without a camera, click the standby stage and press `1`–`4` to preview the shapes. Shift-click scatters the orb.

## Second Brain and GitHub

Open **Second Brain** from the command bar or say `Show my Second Brain`. Save notes and skills, connect entries with `[[Entry title]]`, import Markdown, and import the public repositories owned by your GitHub profile as linked project notes.

In **Projects & links → GitHub focus**, add your username or profile URL. Aurora compares recent activity, identifies a practical improvement, and lets you add that next step to the planner. Private repository access is optional and uses a fine-grained read-only token held in memory for the session.

## Project workspace

The optional local worker indexes an approved project folder for Second Brain questions:

```powershell
npm run workspace
```

The workspace uses explicit indexing, file-size limits, secret filtering, and approval before a file is written. See the [project workspace guide](docs/aurora-project-workspace.md).

## Useful commands

| Say or type | Result |
| --- | --- |
| `What are my tasks?` | Shows open work. |
| `Show my deadlines` | Shows overdue and upcoming dates. |
| `What is the latest news?` | Loads numbered headlines. |
| `Give me more details about the news number 1` | Opens the first story details. |
| `Open the Second Brain and my GitHub status` | Opens both focus views. |
| `What should I do next on GitHub?` | Reads the current GitHub recommendation. |
| `Aurora standby` | Returns to the orb screen. |
| `Stop` | Stops playback and closes the active answer. |

## Privacy and repository safety

Aurora stores local tasks, notes, and preferences in the current Electron/browser profile. GitHub requests happen only when asked. Private GitHub tokens stay in memory for the session. `.env` files, tokens, private keys, generated output, Whisper assets, MediaPipe runtime files, and workspace data are excluded from version control.

Review before pushing:

```powershell
git status
git diff --cached
```

## Current boundaries

- A Windows installer target is configured; builds without a signing certificate may show the normal Windows SmartScreen warning.
- Full Google/Outlook OAuth is not connected; calendar feed support and OAuth wiring are planned.
- Background reminders are still limited to the Aurora process; the native speech bridge is connected for desktop output.

## Project files

- `src/main.jsx` — Aurora command flow, dashboard, tasks, voice controls, Second Brain, GitHub, and news.
- `src/ParticleOrb.jsx` — particle renderer and gesture-driven orb shapes.
- `src/handTrigger.js` and `src/orbGesture.js` — camera landmarks and stabilized gesture state.
- `src/SecondBrain.jsx` and `src/BrainMap.jsx` — notes, skills, graph, and handoff UI.
- `src/learning.js` — study path, news, local AI transport, and progress helpers.
- `electron/main.cjs` — Electron window and native bridges.
- `docs/` — system updates and project workspace documentation.

## License

Private project. Add a license before distributing Aurora publicly.
