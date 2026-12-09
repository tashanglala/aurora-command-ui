# AURORA AI — Focus Command Center

A JARVIS-inspired desktop command center built with Electron, React, and Vite. Aurora starts in standby with a particle/plasma orb. Enable the microphone and say **“Aurora, I’m here, wake up”**, or type the phrase to wake the dashboard.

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

### Project workspace and background worker

Run `npm run workspace` in a separate terminal to start the local API and worker queue. In Second Brain, select a saved GitHub project and choose **Index source**. [Project workspace setup, offline operation, approvals, and verification](docs/aurora-project-workspace.md)

## What works
- Floating Aurora standby orb that listens for the wake phrase
- Original-style intelligence overview after Aurora wakes
- Planner drawer to add, complete, or delete tasks, deadlines, and goals
- Task data is saved with browser/Electron `localStorage`
- Aurora flashes task and deadline answers only after a question or command
- Offline Whisper recognition in the desktop app when its model is installed, Windows speech as a fallback, browser speech recognition in supported browsers, and typed commands
- A local Electron Ollama bridge for faster Companion and Second Brain replies without exposing the browser to cross-origin requests
- A live wake transcript that shows the words Aurora detected and highlights wake-phrase matches
- A PlasmaOrb standby renderer with open-palm formation, flat-hand disc mode, fist/point/peace states, and pinch scattering
- Numbered news briefings with publisher details and links
- A Second Brain library for notes and reusable workflows
- GitHub activity comparisons and a project next step you can add to your planner

## Wake and commands to try
- `Aurora, I’m here, wake up.` The desktop microphone also recognizes `Aurora, wake up. I’m here`. You can still type the shorter `Aurora, I’m here`.
- `What is my deadline now?`
- `What should I do next?`
- `Show my open tasks`
- `Aurora standby` to return to the floating Aurora screen
- `Stop` to stop playback and close the current answer

The Windows app uses the default input device. With Whisper installed, Aurora displays the microphone name while listening, and speech is transcribed locally from short clips held in memory. The wake matcher accepts common Whisper variants such as “I am,” “hear,” “wakeup,” and “Orora,” while rejecting unrelated sentences. If a wake attempt misses, **What Aurora heard** shows the recognizer’s transcription when available. The displayed text clears when you disable the microphone. Without Whisper, Aurora uses the Windows English desktop speech recognizer. Hand tracking controls the standby orb independently: hold an open palm to form the orb, flatten your hand to reshape it into a disc, then pinch to scatter the particles. Choose the speaking voice in **Projects & links → Aurora voice**. The available voices come from the current desktop app or browser.

For Windows development builds, put the [whisper.cpp v1.8.6 x64 CPU release](https://github.com/ggml-org/whisper.cpp/releases/tag/v1.8.6) executable `whisper-cli.exe`, its sibling DLLs, and [`ggml-base.en-q5_1.bin`](https://huggingface.co/ggerganov/whisper.cpp/blob/fb5ed9369c26eaf08392504d8446da431e0fffb9/ggml-base.en-q5_1.bin) directly in the git-ignored `.aurora-whisper/` directory. Packaged builds use `resources/aurora-whisper/`.

### Follow up on the news

Say or type `What is the latest news?` and then `Give me more details about the news number 1`. You can also select a headline. Aurora uses the numbering from the displayed briefing and shows the publisher’s excerpt when the feed provides one. Use **Open original story** for the full article.

### Use Second Brain across AI models

Open **Second Brain** or say `Show my Second Brain`. Save a note for reference or a skill for a workflow you want to repeat. Use **Import file** to bring in a Markdown note or `SKILL.md` as a draft. Review a skill before enabling it. Its Markdown instructions are used as prompt context when enabled. For enabled notes, Aurora retrieves short extracts related to the current question.

The graph groups entries through shared tags. Write `[[Entry title]]` in an entry’s content to make a direct link. Drag to pan, scroll or pinch to zoom, and select a node to see its details. Search highlights matching entries. An empty library shows a labeled example that is separate from your saved entries.

Choose **Import GitHub projects** to add the public repositories owned by your GitHub profile as linked notes. The `github` tag joins them on the graph. Import again to pick up new repositories and keep any edits you made to earlier notes.

For AI replies, run [Ollama](https://ollama.com/) with a local model installed. In Second Brain, open **Aurora’s AI model**, select **Find models**, and choose a model or keep **Automatic**. Your saved entries stay available when the model changes. Try `Use my Second Brain to help me plan my portfolio release` with a related note enabled.

For another AI, open **Bring context to another AI**, select the entries to share, and copy or download the Markdown. An individual skill also has a **Download SKILL.md** action. Place the file in the folder Aurora names, under the receiving agent’s skill location. Copy any separate scripts or reference files your existing skill needs through that agent’s own setup. These handoffs are manual and do not sync between apps or devices. [Agent Skills format](https://agentskills.io/specification)

### Connect GitHub and pick your next step

Use the **Second Brain** and **GitHub status** shortcuts above the command box. Say or type `Aurora, open the Second Brain and my GitHub status` to open the graph with your GitHub report in its sidebar.

In **Projects & links → GitHub focus**, confirm your username or profile URL and choose **Connect GitHub**. Aurora compares the GitHub activity returned for the latest seven days with the seven before and prioritizes an open item or documentation improvement in a current project. Open the supporting GitHub page or use **Add to planner**. Aurora saves the last public report on this device and shows when it was updated. Use **Refresh GitHub** to check for new activity. The improvement suggestions use repository activity, open work and documentation metadata.

Try `How is my GitHub progress?`, `What should I improve on GitHub?`, or `What should I do next on GitHub?`. To include private repositories, use **Connect private repositories** with a fine-grained GitHub token for the selected repositories and read-only permissions. The token and private data stay in memory for the session. [GitHub token setup](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#creating-a-fine-grained-personal-access-token)

## Latest system update · December 9, 2026

- Installed the PlasmaOrb standby renderer and wired its flat-hand disc state into the Aurora status line.
- Added live wake-word matching and visible detected-word feedback through `WakeTranscript`.
- Added the local Ollama IPC bridge and Companion fast path, with request cancellation and model keep-alive support.
- Added offline Whisper capture/transcription files for the packaged Windows app.
- Added voice playback error and stall feedback so silent speech synthesis is visible in the UI.

The current desktop archive is installed locally, but generated `dist/`, Whisper runtime files, MediaPipe assets, `.env` files, tokens, and private keys remain excluded by `.gitignore`.

## Not yet connected
- System calendar sync, background reminders, or Windows installer

## Privacy and safety
Aurora saves Second Brain entries in the current Electron or browser profile. It sends enabled skills and relevant, enabled notes to the selected local Ollama model for AI replies. News and GitHub use network requests when you ask for them. GitHub credentials go directly to GitHub. Aurora also loads its Google Fonts stylesheet when online.

## Files
- `electron/main.cjs` — Electron window and desktop speech bridge
- `src/main.jsx` — command behavior, local task state, and speech controls
- `src/styles.css` — standby orb, original-style dashboard, planner drawer, and response animations
- `index.html` — Vite entry point

## Next development phases
1. Replace localStorage with SQLite via secure Electron IPC.
2. Add streaming responses to the local Ollama integration.
3. Add opt-in project folder selection with file size limits, secret filtering, and explicit user consent.
4. Expand the selection of local speaking voices.
5. Add scheduled Windows notifications, calendar, and weekly reports.
