# Aurora system update — December 9, 2026

## Standby orb

Aurora now uses the PlasmaOrb renderer in standby. An open palm forms the orb, a flat hand reshapes it into a disc, and a pinch scatters the particles. Fist, point, and peace-sign poses have their own stabilized visual states.

## Voice and wake phrase

The desktop app can use local Whisper recognition through Electron. The standby screen shows the microphone device, listening state, expected wake words, and the words Aurora detected. The wake matcher accepts common transcription variants such as “I am,” “hear,” “wakeup,” and “Orora.”

Voice playback reports muted, unavailable, synthesis-error, and stalled-output states in the UI. Typed wake commands remain available when the microphone is disabled.

On Windows desktop builds, spoken replies now use a native `System.Speech` fallback first. This avoids silent Chromium voice output while preserving the selected voice when Windows has a matching voice installed.

## Companion and Second Brain

Companion replies use a short local Ollama prompt, a warm model, a 15-second request deadline, and first-sentence completion for faster spoken feedback. The Electron Ollama bridge keeps local requests on `127.0.0.1` and supports cancellation when a request or window closes.

## GitHub and privacy

GitHub status can compare recent activity, suggest an improvement, and add the next step to the planner. Public repository data is fetched only when requested. Private repository access uses a read-only fine-grained token held in memory for the session.

The repository excludes `.env` files, tokens, private keys, generated `dist/` output, local Whisper assets, MediaPipe runtime files, and workspace data. Review `git diff --cached` before pushing.

## Reminders and calendar

Task reminders are now synchronized to the Electron main process. Windows notifications continue on the configured interval while Aurora is minimized, instead of depending on the visible dashboard timer. The reminder snapshot is stored in the Electron user-data folder and contains task titles, dates, and completion state only.

Projects & links now includes a provider-neutral calendar feed connection. Paste a private Google Calendar or Outlook `.ics` feed URL, choose the provider, and use **Sync calendar** to show upcoming events. Full OAuth account access still requires a provider choice and desktop OAuth credentials; no calendar token is stored by this feed-based connection.

## Verification

- 28 local tests passing.
- Vite production build passing.
- Installed Electron archive verified with a SHA-256 hash.
