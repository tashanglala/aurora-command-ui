# Aurora system update

**19 November 2026 · Singapore time**

Aurora’s local Command Center now opens from the outer Downloads folder, gives you direct shortcuts to Second Brain and GitHub status, and brings your GitHub repositories into the Second Brain graph. The running Aurora app in Edge was connected to **@tashanglala** and imported **19 public repositories**. Your library had **20 saved entries** after import, including the note you already had.

## What changed today

| Change | What you can do now |
| --- | --- |
| Browser launcher | Run `npm run web` from the outer download folder. The launcher passes the command to the nested Aurora app. |
| Overview shortcuts | Click **Second Brain** or **GitHub status** above the command box. Each opens its own view. |
| Combined command | Say or type “Aurora, open the Second Brain and my GitHub status.” The graph opens with the GitHub report in its sidebar. The command also works in Companion mode. |
| GitHub progress | Open **Projects & links → GitHub focus** to compare activity across two seven-day periods, review what to improve, and add the suggested next step to the planner. |
| GitHub project import | Choose **Import GitHub projects** in Second Brain to save your public repositories as linked notes. Repeat the import to pick up new repositories. Aurora skips previously imported repositories and preserves your edits. |

## Start Aurora and find your work

Open [Aurora in your browser](http://127.0.0.1:5173/) if the server is already running. To start it again, run this in PowerShell and leave the terminal open.

```powershell
Set-Location -LiteralPath 'C:\Users\Natasha\Downloads\aurora-command-ui (2)'
npm run web
```

If Aurora is in standby, choose **Type wake phrase** and enter “Aurora, I’m here, wake up,” or say the phrase with the microphone enabled. Once Aurora is awake, you can type these commands or say them while it is listening.

| What to say or type | What opens |
| --- | --- |
| `Aurora, open the Second Brain` | Your notes, skills, and project graph. |
| `Aurora, show my GitHub status` | Your GitHub progress report. |
| `Aurora, open the Second Brain and my GitHub status` | The graph and report together. On narrower screens, the report sits below the graph. |
| `What should I do next on GitHub?` | One suggested project action you can add to the planner. |
| `What should I improve on GitHub?` | A suggested improvement based on the repository information Aurora could read. |
| `What is the latest news?` | A numbered headline briefing. Follow up with `Give me more details about the news number 1`. |

## Work with your GitHub projects

In **Second Brain**, select the **github** tag on the graph to see the linked project notes together. Select a project to read its saved details, click **Open on GitHub** for the repository, or choose **Edit** to add your own context. Aurora imports repository metadata such as the description, primary language, topics, and last push when available. The import covers public repositories owned by the configured profile.

**Refresh GitHub** updates the progress report. **Import GitHub projects** adds repositories to the library. The two actions are manual, so use the first when you want current activity and the second when you have new projects to capture.

At the live check on November 19, GitHub Focus showed **19 active public repositories**, **0 tracked events in the latest seven days**, and **1 in the prior seven days**. The events counted include pushes, opened or merged pull requests, opened or closed issues, newly created repositories, and published releases returned by GitHub. Aurora’s suggested next step was to write a one-line repository description explaining who Space Archaeologist is for and what it helps them do. [Space Archaeologist on GitHub](https://github.com/tashanglala/space-archaeologist-nasa-space-apps-2026)

## What the current system includes

| Area | How it works |
| --- | --- |
| **Second Brain** | Saves notes and reusable skills locally. Shared tags and `[[Entry title]]` links connect items. Drag to pan, scroll or pinch to zoom, and select a node to open it. The map shows up to 160 entries at once. Search can surface entries from a larger library. |
| **AI models and other agents** | Enabled skills and relevant enabled notes are available to replies through the selected local Ollama model. Switching local models keeps the same library. Imported GitHub notes start as references you can enable individually. For another AI app, share selected entries as Markdown or download a skill as `SKILL.md`. |
| **GitHub Focus** | Shows two seven-day activity windows and a repository next step based on activity, open work, and repository metadata. Optional private-repository access is available in **Projects & links** through a read-only token held for the session. |
| **News** | Opens details for a numbered story from the displayed briefing. Aurora shows the publisher’s excerpt when available and links to the original story. |
| **Planner and study** | Tracks tasks, deadlines, study sessions, and pace. Suggested GitHub next steps can become planner tasks. |
| **Command Center** | Supports typed commands and browser speech recognition. Companion mode is available for conversation and ends when you say or type `That's enough`. |

Second Brain entries and the last public GitHub report are saved in the active browser or Electron profile. Open the same browser profile and Aurora address to see that library again. Transfers to other AI apps and devices use the manual exports. GitHub and news need internet access. AI replies use a running local Ollama model.

## Verification

- **Live Aurora in Edge.** Confirmed the browser launch, connected the public GitHub profile, and verified that the import added 19 notes and displayed 20 total saved entries.
- **Browser checks with test data.** Verified both shortcuts, the combined typed and simulated speech commands, Companion routing, GitHub refresh, and desktop and mobile layouts. Verified multi-page import, project links, duplicate prevention, edit preservation, and saved notes after reload.
- **Build.** The React and Vite production build passed and produced frontend assets for the current Aurora project.

## Project files

| Area | Source |
| --- | --- |
| Dashboard and command routing | [main.jsx](../src/main.jsx), [dashboardIntents.js](../src/dashboardIntents.js) |
| Second Brain library and graph | [SecondBrain.jsx](../src/SecondBrain.jsx), [BrainMap.jsx](../src/BrainMap.jsx), [brainGraph.js](../src/brainGraph.js) |
| Local memory and exports | [brain.js](../src/brain.js), [brainHandoff.js](../src/brainHandoff.js) |
| GitHub reporting and import | [GithubFocus.jsx](../src/GithubFocus.jsx), [github.js](../src/github.js), [githubBrain.js](../src/githubBrain.js) |
| News, study, and Ollama | [learning.js](../src/learning.js) |
| Setup and development | [README.md](../README.md) |
