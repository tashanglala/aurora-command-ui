import { fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const worker = fileURLToPath(new URL("./worker.mjs", import.meta.url));
const terminal = new Set(["completed", "failed", "cancelled"]);
const maxAnswer = 64_000;

export class WorkspaceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function append(job, message) {
  job.log = [...job.log.slice(-79), { at: Date.now(), message: String(message).slice(0, 1800) }];
}

function sameSource(project, job) {
  return (project.localPath || project.fullName) === job.sourcePath;
}

function protectedDraftPath(path) {
  return typeof path === "string" && path.split("/").every((segment) =>
    segment && segment !== "." && segment !== ".." && !/[<>:"\\|?*\x00-\x1f]/.test(segment) &&
    !/[. ]$/.test(segment) && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(segment));
}

export function validateProposal(project, proposal) {
  const change = proposal?.changes?.[0];
  const snapshot = project?.snapshot;
  if (!snapshot || proposal?.revision !== snapshot.revision || proposal?.changes?.length !== 1 ||
    !protectedDraftPath(change?.path) || typeof change?.before !== "string" || !change.before.trim() ||
    change.before.length > 16_000 || typeof change.after !== "string" || !change.after.trim() ||
    change.after.length > 20_000 || change.before === change.after) return null;

  const file = snapshot.files.find((entry) => entry.path === change.path);
  if (!file || file.redacted || typeof file.text !== "string") return null;
  const location = file.text.indexOf(change.before);
  if (location < 0 || file.text.indexOf(change.before, location + 1) !== -1) return null;
  return { file, text: file.text.slice(0, location) + change.after + file.text.slice(location + change.before.length) };
}

async function writeDraft(dataDir, job, checked) {
  const drafts = join(dataDir, "drafts");
  await mkdir(drafts, { recursive: true, mode: 0o700 });
  const folder = await mkdtemp(join(drafts, `${job.id}-`));
  for (const [name, text] of [["before", checked.file.text], ["after", checked.text]]) {
    const dir = resolve(folder, name);
    const target = resolve(dir, ...checked.file.path.split("/"));
    if (!target.startsWith(dir + sep)) throw new WorkspaceError(409, "The proposal filename is invalid.");
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, text, { flag: "wx", mode: 0o600 });
  }
  if (typeof job.result.proposal.diff === "string") {
    await writeFile(join(folder, "proposal.diff"), job.result.proposal.diff.slice(0, maxAnswer), { flag: "wx", mode: 0o600 });
  }
  return folder;
}

function workerEnvironment() {
  const keys = ["Path", "PATH", "SystemRoot", "SYSTEMROOT", "WINDIR", "TMP", "TEMP", "TMPDIR",
    "AURORA_OLLAMA_URL", "AURORA_EMBED_MODEL", "AURORA_WORKSPACE_OFFLINE"];
  return Object.fromEntries(keys.filter((key) => process.env[key] !== undefined).map((key) => [key, process.env[key]]));
}

export function startQueue({ store, dataDir, roots, allowNetwork = true }) {
  let active = null;
  const approving = new Set();
  for (const job of store.running()) {
    job.status = "queued";
    job.partial = "";
    append(job, "Recovered after restart. The read-only work will start again.");
    store.saveJob(job);
  }

  function complete(job, result) {
    store.transaction(() => {
      const project = store.getProject(job.projectId);
      if (!sameSource(project, job)) throw new Error("This project's source changed during the job. Queue a new job for the current source.");
      if (job.kind === "index") {
        if (!result?.snapshot) throw new Error("The worker did not return a source snapshot.");
        const previous = project.snapshot;
        project.snapshot = result.snapshot;
        if (!previous || previous.revision !== result.snapshot.revision) {
          project.history = [...project.history.slice(-99), { kind: "index", at: Date.now(), revision: result.snapshot.revision }];
        }
        store.saveProject(project);
        job.result = { answer: `Indexed ${result.snapshot.files.length} files.`, references: [] };
      } else {
        job.result = {
          ...result,
          answer: String(result?.answer || "").slice(0, maxAnswer),
          references: Array.isArray(result?.references) ? result.references.slice(0, 30) : [],
        };
        if (job.kind === "ask" || job.kind === "agent") {
          if (job.result.role && !project.agentRoles.includes(job.result.role)) project.agentRoles.push(job.result.role);
          project.conversations = [...project.conversations.slice(-99), {
            id: job.id, question: job.question, answer: job.result.answer, references: job.result.references,
            role: job.result.role || job.role, revision: project.snapshot?.revision, createdAt: Date.now(),
          }];
          if (job.result.role === "planner" && Array.isArray(result?.tasks)) {
            const existing = new Set(project.tasks.map((task) => task.title.toLowerCase()));
            for (const item of result.tasks.slice(0, Math.min(12, 500 - project.tasks.length))) {
              const title = typeof item?.title === "string" ? item.title.trim().slice(0, 180) : "";
              if (!title || existing.has(title.toLowerCase())) continue;
              const role = ["planner", "developer", "debugger", "security", "devops", "memory"].includes(item.role) ? item.role : null;
              project.tasks.push({ id: randomUUID(), title, done: false, role, createdAt: Date.now() });
              existing.add(title.toLowerCase());
            }
          }
          store.saveProject(project);
        }
      }
      job.partial = "";
      if (job.result.proposal && validateProposal(project, job.result.proposal)) {
        job.status = "awaiting_approval";
        append(job, "A change is ready for review. Approval creates an isolated draft.");
      } else {
        delete job.result.proposal;
        job.status = "completed";
        append(job, "Completed.");
      }
      store.saveJob(job);
    });
  }

  function fail(job, message) {
    job.status = "failed";
    job.error = String(message || "Worker stopped unexpectedly.").slice(0, 1800);
    job.partial = "";
    append(job, job.error);
    store.saveJob(job);
  }

  function tick() {
    if (active) return;
    const job = store.next(Date.now());
    if (!job) return;
    const project = store.getProject(job.projectId);
    if (!sameSource(project, job)) { fail(job, "The configured source changed. Queue a new job for the current source."); return; }
    job.status = "running";
    job.startedAt = Date.now();
    append(job, "Worker started.");
    store.saveJob(job);
    let child;
    try {
      child = fork(worker, [], { env: workerEnvironment(), execArgv: [], stdio: ["ignore", "ignore", "ignore", "ipc"], windowsHide: true });
    } catch (error) {
      fail(job, error.message);
      return;
    }
    const execution = { child, job, timer: null, savedAt: 0 };
    active = execution;
    const end = (failure, result) => {
      if (active !== execution) return;
      active = null;
      clearTimeout(execution.timer);
      child.kill();
      try {
        if (failure) fail(job, failure);
        else complete(job, result);
      } catch (error) { fail(job, error.message); }
    };
    execution.timer = setTimeout(() => end("The worker exceeded its 20-minute execution limit."), 20 * 60_000);
    child.on("error", (error) => end(error.message));
    child.on("close", (code) => end(`Worker exited before reporting a result (${code ?? "signal"}).`));
    child.on("message", (message) => {
      if (active !== execution || !message) return;
      if (message.type === "log") {
        append(job, message.message);
        store.saveJob(job);
      } else if (message.type === "chunk" && typeof message.content === "string") {
        job.partial = (job.partial + message.content).slice(0, maxAnswer);
        if (Date.now() - execution.savedAt >= 150) {
          execution.savedAt = Date.now();
          store.saveJob(job);
        }
      } else if (message.type === "complete") end(null, message.result);
      else if (message.type === "failed") end(message.message || "The worker could not complete the job.");
    });
    child.send({ type: "run", job, project, roots, allowNetwork }, (error) => { if (error) end(error.message); });
  }

  const timer = setInterval(() => tick(), 350);

  return {
    state: () => ({ workerOnline: true, workerState: active ? "running" : "idle", activeJob: active?.job.id || null }),
    enqueue(projectId, input) {
      const job = { ...input, id: randomUUID(), projectId, status: "queued", createdAt: Date.now(), log: [], partial: "" };
      append(job, "Queued.");
      store.saveJob(job);
      return job;
    },
    async action(projectId, id, action) {
      const job = store.getJob(id);
      if (!job || job.projectId !== projectId) throw new WorkspaceError(404, "Job not found.");
      if (approving.has(id)) throw new WorkspaceError(409, "This approval is already being saved.");
      if (action === "approve") {
        if (job.status !== "awaiting_approval") throw new WorkspaceError(409, "This job has no pending proposal.");
        const record = store.getProject(projectId);
        const checked = validateProposal(record, job.result.proposal);
        if (!checked) throw new WorkspaceError(409, "This proposal no longer matches the indexed source. Request a new proposal.");
        approving.add(id);
        try {
          job.exportPath = await writeDraft(dataDir, job, checked);
          job.status = "completed";
          append(job, "Approved and exported to an isolated draft.");
          store.transaction(() => {
            const latest = store.getProject(projectId);
            latest.history = [...latest.history.slice(-99), {
              kind: "approval", at: Date.now(), jobId: id, path: checked.file.path, summary: job.result.proposal.summary,
            }];
            store.saveProject(latest);
            store.saveJob(job);
          });
        } finally { approving.delete(id); }
        return job;
      }
      if ((action === "cancel" && !terminal.has(job.status)) || (action === "decline" && job.status === "awaiting_approval")) {
        if (active?.job.id === id) {
          const execution = active;
          active = null;
          clearTimeout(execution.timer);
          execution.child.kill();
        }
        job.status = "cancelled";
        job.partial = "";
        append(job, action === "decline" ? "Proposal declined." : "Cancelled.");
      } else if (action === "retry" && ["failed", "cancelled"].includes(job.status)) {
        Object.assign(job, { status: "queued", partial: "", scheduledAt: Date.now() });
        delete job.error;
        delete job.result;
        append(job, "Queued for retry.");
      } else throw new WorkspaceError(409, "This action is unavailable for the current job status.");
      store.saveJob(job);
      return job;
    },
    stop() {
      clearInterval(timer);
      if (!active) return;
      const execution = active;
      active = null;
      clearTimeout(execution.timer);
      execution.child.kill();
    },
  };
}
