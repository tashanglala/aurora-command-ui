import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createServer as createSecureServer } from "node:https";
import { hostname } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { openWorkspaceStore } from "./store.mjs";
import { startQueue, WorkspaceError } from "./jobs.mjs";
import { getOllamaStatus } from "./ollama.mjs";
import { searchProject } from "./worker.mjs";
import { authorizeLocalPath } from "./indexing.mjs";
import { repositoryUrl } from "../src/github.js";

const roles = new Set(["auto", "planner", "developer", "debugger", "security", "devops", "memory"]);
const kinds = new Set(["index", "ask", "agent", "check"]);
const port = Number(process.env.AURORA_WORKSPACE_PORT || 4318);
const roots = (process.env.AURORA_PROJECT_ROOTS || "").split(delimiter).map((path) => path.trim()).filter(Boolean);
const remoteToken = process.env.AURORA_REMOTE_TOKEN || "";
const tlsCert = process.env.AURORA_TLS_CERT;
const tlsKey = process.env.AURORA_TLS_KEY;
const remote = Boolean(remoteToken || tlsCert || tlsKey);
const allowNetwork = process.env.AURORA_WORKSPACE_OFFLINE !== "1";
const bind = process.env.AURORA_WORKSPACE_BIND || "127.0.0.1";
const dataDir = resolve(process.env.AURORA_WORKSPACE_DATA || fileURLToPath(new URL("../.aurora-workspace", import.meta.url)));
const apiRoot = "/api/workspace";
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Set AURORA_WORKSPACE_PORT to a valid TCP port.");
if (remote && (!tlsCert || !tlsKey || !/^[a-zA-Z0-9_-]{32,}$/.test(remoteToken))) {
  throw new Error("Remote mode requires a TLS certificate, TLS key, and a random URL-safe AURORA_REMOTE_TOKEN of at least 32 characters.");
}
if (!remote && bind !== "127.0.0.1") throw new Error("The local Aurora workspace can only listen on 127.0.0.1.");
const tls = remote ? { cert: readFileSync(tlsCert), key: readFileSync(tlsKey), minVersion: "TLSv1.2" } : null;

function claimDataDirectory() {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const lock = join(dataDir, "server.lock");
  const claim = () => writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 });
  try { claim(); }
  catch (error) {
    if (error.code !== "EEXIST") throw error;
    const owner = Number(readFileSync(lock, "utf8"));
    if (!Number.isSafeInteger(owner) || owner <= 0) throw new Error("An existing Aurora workspace lock has no valid owner.");
    try { process.kill(owner, 0); }
    catch (probe) {
      if (probe.code !== "ESRCH") throw new Error("Aurora workspace data is already in use.");
      unlinkSync(lock);
      claim();
      return release;
    }
    throw new Error("An Aurora workspace service is already using this data directory.");
  }
  return release;

  function release() {
    try { if (Number(readFileSync(lock, "utf8")) === process.pid) unlinkSync(lock); } catch { /* Already removed. */ }
  }
}

function json(response, status, data) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'",
  });
  response.end(JSON.stringify(data));
}

function checkClient(request) {
  if (request.headers["x-aurora-workspace"] !== "1") throw new WorkspaceError(403, "Aurora workspace client header required.");
  const origin = request.headers.origin;
  if (origin && !/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(origin)) {
    throw new WorkspaceError(403, "Open Aurora from its local browser address.");
  }
  if (remote) {
    const expected = Buffer.from(`Bearer ${remoteToken}`);
    const actual = Buffer.from(request.headers.authorization || "");
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      throw new WorkspaceError(401, "Remote worker authentication failed.");
    }
  } else if (request.headers.host !== `127.0.0.1:${port}` && request.headers.host !== `localhost:${port}`) {
    throw new WorkspaceError(403, "Use the local Aurora workspace address.");
  }
}

async function body(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers["content-type"] || "")) {
    throw new WorkspaceError(415, "Send JSON to the workspace service.");
  }
  if (Number(request.headers["content-length"]) > 192_000) throw new WorkspaceError(413, "Request is too large.");
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > 192_000) throw new WorkspaceError(413, "Request is too large.");
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
  } catch { /* Report malformed JSON below. */ }
  throw new WorkspaceError(400, "Request must be a JSON object.");
}

function text(value, maximum, label, required = false) {
  const data = typeof value === "string" ? value.trim() : "";
  if (data.length > maximum || (required && !data)) throw new WorkspaceError(400, `${label} must contain ${required ? "1–" : "up to "}${maximum} characters.`);
  return data;
}

function publicProject(project) {
  const visible = { ...project };
  if (project.snapshot) {
    const { files, retrieval, ...metadata } = project.snapshot;
    visible.snapshot = { ...metadata, files: files.map(({ path, language, redacted }) => ({ path, language, redacted })) };
  }
  return visible;
}

function publicJob({ library, sourcePath, ...job }) { return job; }
function sourceKey(project) { return project.localPath || project.fullName; }

function enabledLibrary(values) {
  if (remote || !Array.isArray(values)) return [];
  return values.slice(0, 8)
    .filter((item) => item && ["note", "skill"].includes(item.kind) && typeof item.body === "string")
    .map(({ kind, title, body: content }) => ({ kind, title: String(title || "").slice(0, 100), body: content.slice(0, 1800) }));
}

function jobRequest(input, project) {
  if (!kinds.has(input.kind)) throw new WorkspaceError(400, "Choose a supported job type.");
  if (input.kind === "index" && !project.localPath && !allowNetwork) {
    throw new WorkspaceError(409, "Offline mode requires an authorized local folder to refresh this source index.");
  }
  if (input.kind !== "index" && !project.snapshot) throw new WorkspaceError(409, "Index this project's source files before running this job.");
  const role = input.role || "auto";
  if (!roles.has(role)) throw new WorkspaceError(400, "Choose a supported agent.");
  if (input.scheduledAt != null && (!Number.isSafeInteger(input.scheduledAt) || input.scheduledAt > Date.now() + 366 * 86400000)) {
    throw new WorkspaceError(400, "Choose an execution time within the next year.");
  }
  return {
    kind: input.kind, role,
    question: text(input.question, 4000, "Question", ["ask", "agent"].includes(input.kind)),
    model: text(input.model, 180, "Model"),
    scheduledAt: Math.max(input.scheduledAt || 0, Date.now()),
    sourcePath: sourceKey(project),
    library: enabledLibrary(input.library),
  };
}

const release = claimDataDirectory();
process.on("exit", release);
const store = openWorkspaceStore(join(dataDir, "workspace.sqlite"));
let queue;

async function route(request, response) {
  checkClient(request);
  const url = new URL(request.url, "http://localhost");
  if (!url.pathname.startsWith(apiRoot + "/")) throw new WorkspaceError(404, "Workspace route not found.");
  const parts = url.pathname.slice(apiRoot.length + 1).split("/");
  const method = request.method;

  if (method === "GET" && url.pathname === apiRoot + "/health") {
    return json(response, 200, {
      available: true, mode: remote ? "remote" : "local", offline: !allowNetwork, machine: hostname(),
      localRootsConfigured: roots.length > 0, ...queue.state(), ollama: await getOllamaStatus(),
    });
  }

  if (method === "GET" && parts.length === 1 && parts[0] === "projects") {
    return json(response, 200, { projects: store.projectGraph() });
  }

  if (method === "POST" && parts.length === 1 && parts[0] === "projects") {
    const input = await body(request);
    const fullName = text(input.fullName, 150, "Repository", true);
    const canonical = repositoryUrl(fullName);
    if (!canonical) throw new WorkspaceError(400, "Choose a valid GitHub repository from Second Brain.");
    const id = createHash("sha256").update(fullName.toLowerCase()).digest("hex").slice(0, 24);
    let project = store.getProject(id);
    if (!project) {
      project = { id, title: text(input.title, 100, "Project title") || fullName.split("/")[1],
        fullName, url: canonical, localPath: "", snapshot: null, memories: [], conversations: [],
        tasks: [], history: [], agentRoles: [], createdAt: Date.now() };
      store.saveProject(project);
    }
    return json(response, 200, publicProject(project));
  }

  if (parts[0] !== "projects" || !/^[a-f0-9]{24}$/.test(parts[1] || "")) throw new WorkspaceError(404, "Workspace route not found.");
  const id = parts[1];
  let project = store.getProject(id);
  if (!project) throw new WorkspaceError(404, "Project workspace not found.");
  if (method === "GET" && parts.length === 2) return json(response, 200, publicProject(project));
  if (method === "GET" && parts.length === 3 && parts[2] === "jobs") return json(response, 200, { jobs: store.listJobs(id).map(publicJob) });
  if (method === "GET" && parts.length === 3 && parts[2] === "file") {
    const file = project.snapshot?.files.find(({ path }) => path === url.searchParams.get("path"));
    if (!file) throw new WorkspaceError(404, "This file is not in the current source index.");
    return json(response, 200, file);
  }
  if (["GET", "POST"].includes(method) && parts.length === 3 && parts[2] === "search") {
    const input = method === "POST" ? await body(request) : { query: url.searchParams.get("query") };
    const query = text(input.query, 500, "Search query", true);
    const memories = [...project.memories, ...enabledLibrary(input.library)];
    const hits = await searchProject({ ...project, memories }, query, {});
    return json(response, 200, { hits });
  }
  if (method === "POST" && parts.length === 3 && parts[2] === "local") {
    const input = await body(request);
    const candidate = text(input.path, 1500, "Folder path");
    let localPath = "";
    if (candidate) {
      try { localPath = await authorizeLocalPath(candidate, roots); }
      catch (error) { throw new WorkspaceError(400, error.message); }
    }
    project = store.getProject(id);
    if (localPath !== project.localPath) {
      project.localPath = localPath;
      project.snapshot = null;
      project.history = [...project.history.slice(-99), { kind: "source", at: Date.now(), local: Boolean(localPath) }];
      store.saveProject(project);
    }
    return json(response, 200, publicProject(project));
  }
  if (method === "POST" && parts.length === 3 && parts[2] === "jobs") {
    const input = await body(request);
    project = store.getProject(id);
    return json(response, 202, publicJob(queue.enqueue(id, jobRequest(input, project))));
  }
  if (method === "POST" && parts.length === 5 && parts[2] === "jobs" && /^[a-f0-9-]{36}$/.test(parts[3])) {
    return json(response, 200, publicJob(await queue.action(id, parts[3], parts[4])));
  }
  if (method === "POST" && parts.length === 3 && parts[2] === "memories") {
    const input = await body(request);
    project = store.getProject(id);
    const memory = text(input.text, 12_000, "Memory", true);
    if (project.memories.length >= 500) throw new WorkspaceError(409, "This project has reached 500 saved memories.");
    if (!project.memories.some((item) => item.text === memory)) {
      project.memories.push({ id: randomUUID(), text: memory, createdAt: Date.now() });
      store.saveProject(project);
    }
    return json(response, 200, publicProject(project));
  }
  if (method === "POST" && parts.length === 3 && parts[2] === "tasks") {
    const input = await body(request);
    project = store.getProject(id);
    if (input.action === "add") {
      const title = text(input.title, 180, "Task title", true);
      if (project.tasks.length >= 500) throw new WorkspaceError(409, "This project has reached 500 tasks.");
      project.tasks.push({ id: randomUUID(), title, done: false, createdAt: Date.now() });
    } else if (input.action === "toggle") {
      const task = project.tasks.find((item) => item.id === input.id);
      if (!task) throw new WorkspaceError(404, "Task not found.");
      task.done = !task.done;
    } else throw new WorkspaceError(400, "Choose a supported task action.");
    store.saveProject(project);
    return json(response, 200, publicProject(project));
  }
  throw new WorkspaceError(404, "Workspace route not found.");
}

function handler(request, response) {
  route(request, response).catch((error) => {
    if (!(error instanceof WorkspaceError)) console.error(error);
    if (!response.headersSent && !response.destroyed) {
      json(response, error instanceof WorkspaceError ? error.status : 500,
        { error: error instanceof WorkspaceError ? error.message : "The Aurora workspace operation failed. Check the service console." });
    }
  });
}

const server = remote ? createSecureServer(tls, handler) : createServer(handler);
server.on("error", (error) => {
  console.error(`Workspace could not listen on ${bind}:${port}: ${error.message}`);
  process.exit(1);
});
server.listen(port, bind, () => {
  queue = startQueue({ store, dataDir, roots, allowNetwork });
  console.log(`Aurora workspace and worker queue ready at ${remote ? "https" : "http"}://${bind}:${port} (${allowNetwork ? "network enabled" : "offline"}).`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    queue?.stop();
    server.close(() => { store.close(); release(); });
  });
}
