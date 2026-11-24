# Aurora project workspace

Aurora’s Second Brain graph opens a development workspace when you select an imported GitHub project. Its source index, chats, tasks, memories, and worker history are saved separately from the original Second Brain library. Your notes, skills, imported repository links, and AI model preference continue to use the existing browser or Electron profile.

## Start on your computer

Use Node.js 24 and the existing Aurora installation. These commands work from the extracted Downloads folder with the outer launcher, or from the nested app folder.

| Terminal | Command | Purpose |
| --- | --- | --- |
| 1 | `ollama serve` | Start Ollama if the Ollama desktop app is stopped. |
| 2 | `npm run workspace` | Start the workspace API and the queue. The service launches a separate worker process for each running job. |
| 3 | `npm run web` | Start the Aurora browser UI. Open [Aurora](http://127.0.0.1:5173/). |

Keep terminal 2 running for background jobs. It can keep working when the browser is closed. The worker machine must remain running and awake. Use `npm run dev` from the nested app folder to open Electron in development with the same local service.

## Work on a project

1. Wake Aurora and open **Second Brain**. Select one of your imported GitHub project nodes or choose its name in **Library**.
2. Choose **Index source** to authorize reading the public default branch of that repository. To use a local checkout instead, authorize it with `AURORA_PROJECT_ROOTS`, select **Local source folder**, and enter its path on the worker machine.
3. Open **Source** to inspect files or search the index, documents, and saved memories. Use **Project chat** for questions about this repository. Source references in a reply open the indexed file and line. Use **Save to memory** when a conversation should become a durable project decision.
4. Open **AI agents** to assign work, set a future execution time, view partial replies and logs, or run the built-in source checks. The Planner can create role-assigned checklist items in **Memory**.
5. When the Developer produces a valid file proposal, open the diff and choose **Approve draft** or **Decline**. Approval exports before and after files and a unified diff into a new isolated draft folder. The original checkout stays available for your own review and merge workflow.

With a project workspace selected, you can say or type commands such as these.

- `Aurora, analyze this project and explain its architecture.`
- `Aurora, check why my login is not working.`
- `Aurora, assign the Developer Agent to improve the dashboard.`
- `Aurora, review the security of this application.`
- `Aurora, run the available tests and explain the failures.`
- `Aurora, summarize all unfinished work in this repository.`

The tests command queues **source checks** in this version. The checker parses supported JavaScript and JSON files in the snapshot and reports failures with file references.

## Local and offline operation

Use `ollama list` to check which models are downloaded. Start Ollama with `OLLAMA_NO_CLOUD=1` if you want Ollama itself to disable cloud features. To use embeddings, download a supported model before going offline. The workspace shows the connected Ollama instance and the model available to it. [Ollama local operation](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features)

```powershell
$env:OLLAMA_NO_CLOUD = '1'
ollama serve
```

In the workspace terminal, allow just the directories you want the worker to read. On Windows, separate multiple roots with a semicolon.

```powershell
$env:AURORA_PROJECT_ROOTS = 'C:\path\to\authorized-projects'
$env:AURORA_WORKSPACE_OFFLINE = '1'
npm run workspace
```

An existing source snapshot, local-folder indexing, source checks, memories, and queue operations remain available offline. Project chat needs a downloaded local chat model. Semantic search uses locally available embeddings. A text-search fallback is available if the embedding model is absent. Fetching a fresh GitHub snapshot requires internet access and a workspace started with public indexing enabled.

## Configuration

| Variable | Used by | Purpose |
| --- | --- | --- |
| `AURORA_WORKSPACE_PORT` | Workspace and Vite | Local API port. Default `4318`. |
| `AURORA_WORKSPACE_DATA` | Workspace | SQLite and isolated draft directory. Default `.aurora-workspace` in the app folder. Run one workspace service per data directory. |
| `AURORA_PROJECT_ROOTS` | Workspace | Explicit directory allowlist for local indexing. Empty by default. |
| `AURORA_WORKSPACE_OFFLINE` | Workspace | Set to `1` to disable public GitHub source fetches. |
| `AURORA_OLLAMA_URL` | Workspace | Ollama HTTP loopback origin. Default `http://127.0.0.1:11434`. The workspace recognizes literal IPv4 or IPv6 loopback addresses. |
| `AURORA_EMBED_MODEL` | Workspace | Optional installed local embedding model, such as `nomic-embed-text`. |
| `AURORA_TLS_CERT`, `AURORA_TLS_KEY` | Remote workspace | Paths to a trusted TLS certificate and its private key on the worker machine. |
| `AURORA_REMOTE_TOKEN` | Remote workspace | Random URL-safe bearer token of at least 32 characters, provided as an environment secret. |
| `AURORA_WORKSPACE_BIND` | Remote workspace | Worker listener address. The default is loopback. Bind to a private interface only when you have configured TLS and authentication. |
| `AURORA_WORKSPACE_REMOTE_URL`, `AURORA_WORKSPACE_REMOTE_TOKEN` | Local Vite process | HTTPS origin of the remote workspace and the matching bearer token. Vite keeps the token on the server side. |

Source review is bounded. The index prioritizes source files and documentation and skips binaries, dependencies, build output, excluded credential paths, and links that would escape an authorized folder. Repository text and model outputs are untrusted data. The model’s tool can read bounded lines of the selected index only. Approved drafts are revision-bound copies, and requests to run profile-specific shell commands, access credentials, push, merge, or deploy are outside the execution paths.

## Optional remote worker

This source includes an HTTPS and bearer-token configuration for a remote workspace. It has not been deployed or verified against an always-on server. Setup requires a trusted TLS certificate, a private network or equivalent controlled path, an always-on machine with Node.js and local Ollama, durable storage, and authorized source folders or public GitHub access.

On that worker, set its TLS, token, bind, data, and optional project-root variables, then run `npm run workspace`. On your computer, set the matching remote URL and token in the Vite terminal before running `npm run web`. The **Execution** field shows the connected worker’s machine and current state. If your PC is off and no reachable configured worker is running, there is no machine to execute queued work.

## Implementation and verification

### Implemented and verified

- SQLite project storage and a forked worker queue with timestamps, cancellation, retry, and restart recovery.
- Authorized local source indexing, public GitHub source retrieval against verified API responses, stack detection, file exploration, source references, project memory, and source search.
- Streaming chat and the six agent roles with controlled source-line retrieval. Automated model checks use local HTTP test responses. The selected machine’s real Ollama connection is checked separately.
- The approval path for a revision-bound Developer proposal, including the isolated draft files and original-source integrity.
- Built-in JavaScript and JSON syntax checks in a separate process. That process parses indexed text and does not load project scripts.

### Implemented but not fully verified

- The authenticated TLS remote-worker path is prepared for a real deployment. Verification against an always-on remote host requires that host and its trusted certificate.
- Semantic search depends on the embedding model installed on the execution machine. The vector retrieval and text fallback paths have automated coverage.

### Planned

- Execution of repository-defined test suites in a hardened sandbox, complete Git worktrees for larger or multi-file changes, and multi-agent handoff across longer plans.
- Automatic recurring change monitoring, authenticated private-source indexing, and production deployment integrations.

### Unavailable without additional infrastructure

- Background work with the local PC off requires a deployed remote worker. Repository scripts, unrestricted shell execution, Git publishing, and deployment are outside the current job runner.
- The workspace service runs alongside the browser or development Electron shell. A packaged installer with service registration is a separate deployment deliverable.

## Run the checks

```powershell
npm run test:workspace
```

From the nested Aurora app folder, run `npm run build` to produce the frontend assets. The backend tests start temporary loopback services and exercise a real worker process without using your saved browser profile or workspace database.
