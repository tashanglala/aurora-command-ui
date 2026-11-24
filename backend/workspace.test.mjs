import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";

const projectTitle = "export const statusLabel = 'original status';\r\n";
const revisedTitle = "export const statusLabel = 'ready status';\r\n";
const memory = "Use blue labels in the project status view.";
const service = fileURLToPath(new URL("./server.mjs", import.meta.url));

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const finished = once(child, "exit");
  child.kill();
  await finished;
}

function start(port, directory, roots, ollama) {
  const env = { ...process.env, AURORA_WORKSPACE_PORT: String(port), AURORA_WORKSPACE_DATA: directory,
    AURORA_PROJECT_ROOTS: roots, AURORA_WORKSPACE_OFFLINE: "1", AURORA_OLLAMA_URL: `http://127.0.0.1:${ollama}`,
    AURORA_WORKSPACE_BIND: "127.0.0.1", AURORA_EMBED_MODEL: "" };
  for (const key of ["AURORA_TLS_CERT", "AURORA_TLS_KEY", "AURORA_REMOTE_TOKEN", "NODE_OPTIONS"]) delete env[key];
  const child = spawn(process.execPath, [service], { env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => { output = (output + chunk).slice(-4000); });
  return { child, output: () => output };
}

function fakeOllama(seen) {
  return createServer(async (request, response) => {
    const json = (value) => {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(value));
    };
    if (request.url === "/api/tags") {
      json({ models: [{ name: "workspace-fixture:latest" }] });
    } else if (request.url === "/api/show") {
      json({ capabilities: ["completion"] });
    } else if (request.url === "/api/chat") {
      let input = "";
      for await (const chunk of request) input += chunk;
      const parsed = JSON.parse(input);
      seen.push(parsed);
      response.writeHead(200, { "Content-Type": "application/x-ndjson" });
      if (parsed.format?.required?.includes("replacement")) {
        response.end(JSON.stringify({ message: { content: JSON.stringify({ summary: "Update the status label", path: "src/status.mjs",
          line: 1, endLine: 1, replacement: revisedTitle.trimEnd() }) }, done: true }) + "\n");
      } else if (parsed.format?.required?.includes("tasks")) {
        response.end(JSON.stringify({ message: { content: JSON.stringify({ tasks: [{ title: "Add a status regression check", role: "debugger" }] }) }, done: true }) + "\n");
      } else {
        response.write(JSON.stringify({ message: { content: "The status label " }, done: false }) + "\n");
        await pause(500);
        response.end(JSON.stringify({ message: { content: "comes from [src/status.mjs:1]." }, done: true }) + "\n");
      }
    } else {
      response.writeHead(404).end();
    }
  });
}

async function until(probe, description, { timeout = 12_000 } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await probe();
    if (value) return value;
    await pause(65);
  }
  assert.fail(`Timed out waiting for ${description}`);
}

test("Aurora workspace persists authorized source, chats, jobs and approved isolated drafts", { timeout: 60_000 }, async (t) => {
  const temporary = await realpath(tmpdir());
  const sandbox = await mkdtemp(join(temporary, "aurora-workspace-test-"));
  const directory = join(sandbox, "data");
  const root = join(sandbox, "authorized");
  const checkout = join(root, "sample");
  const outside = join(sandbox, "outside");
  const source = join(checkout, "src", "status.mjs");
  await mkdir(join(checkout, "src"), { recursive: true });
  await mkdir(outside);
  await Promise.all([
    writeFile(source, projectTitle),
    writeFile(join(checkout, "src", "syntax-error.mjs"), "export const incomplete = ;\n"),
    writeFile(join(checkout, "src", "parse-only.mjs"), "throw new Error('This fixture must not execute.');\n"),
    writeFile(join(checkout, "package.json"), JSON.stringify({ type: "module", dependencies: { react: "^18.0.0" } })),
    writeFile(join(checkout, ".env"), "EXAMPLE_TEST_VALUE=excluded\n"),
  ]);

  let running;
  const seen = [];
  const model = fakeOllama(seen);
  t.after(async () => {
    await stop(running?.child);
    if (model.listening) await new Promise((done) => model.close(done));
    const name = relative(temporary, sandbox);
    assert.match(name, /^aurora-workspace-test-[A-Za-z0-9]+$/);
    await rm(sandbox, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
  });
  const modelPort = await listen(model);
  const reservation = createServer();
  const port = await listen(reservation);
  await new Promise((resolve) => reservation.close(resolve));
  const base = `http://127.0.0.1:${port}/api/workspace`;

  async function call(path, { body, auth = true, status = 200 } = {}) {
    const headers = auth ? { "X-Aurora-Workspace": "1" } : {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(base + path, { method: body === undefined ? "GET" : "POST", headers,
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(3500) });
    const data = await response.json();
    assert.equal(response.status, status, `${path}: ${JSON.stringify(data)}`);
    return data;
  }

  async function ready() {
    running = start(port, directory, root, modelPort);
    return until(async () => {
      if (running.child.exitCode !== null || running.child.signalCode !== null) assert.fail(`Backend exited: ${running.output()}`);
      try { return await call("/health"); }
      catch (error) { if (error.name === "TypeError") return null; throw error; }
    }, "backend health");
  }

  const health = await ready();
  assert.equal(health.mode, "local");
  assert.equal(health.offline, true);
  assert.equal(health.workerOnline, true);
  assert.equal(health.ollama.defaultModel, "workspace-fixture:latest");
  assert.match((await call("/health", { auth: false, status: 403 })).error, /header required/i);
  const project = await call("/projects", { body: { fullName: "example/status", title: "Sample status" } });
  const path = `/projects/${project.id}`;
  const jobs = `${path}/jobs`;
  const getJob = async (id) => (await call(jobs)).jobs.find((job) => job.id === id);
  const waitForJob = (id, expected) => until(async () => {
    const job = await getJob(id);
    if (job?.status === "failed" && expected !== "failed") assert.fail(job.error);
    return job?.status === expected ? job : null;
  }, `${id} to become ${expected}`);
  const enqueue = (body) => call(jobs, { body, status: 202 });
  const action = (id, action) => call(`${jobs}/${id}/${action}`, { body: {} });

  await call(jobs, { body: { kind: "index" }, status: 409 });
  await call(`${path}/local`, { body: { path: outside }, status: 400 });
  assert.equal((await call(`${path}/local`, { body: { path: checkout } })).localPath, await realpath(checkout));
  const index = await enqueue({ kind: "index" });
  await waitForJob(index.id, "completed");
  const indexed = await call(path);
  assert.match(indexed.snapshot.revision, /^sha256:/);
  assert.ok(indexed.snapshot.overview.frameworks.includes("React"));
  assert.ok(!indexed.snapshot.files.some(({ path }) => path === ".env"));
  assert.ok(!Object.hasOwn(indexed.snapshot.files[0], "text"));
  assert.equal((await call(`${path}/file?path=src%2Fstatus.mjs`)).text, projectTitle);
  assert.match((await call(`${path}/search?query=statusLabel`)).hits[0].excerpt, /original status/);

  await call(`${path}/memories`, { body: { text: memory } });
  await call(`${path}/memories`, { body: { text: memory } });
  assert.equal((await call(path)).memories.length, 1);
  assert.equal((await call(`${path}/search?query=blue`)).hits[0].source, "memory");
  const withTask = await call(`${path}/tasks`, { body: { action: "add", title: "Review the status label" } });
  const task = withTask.tasks[0];
  assert.equal((await call(`${path}/tasks`, { body: { action: "toggle", id: task.id } })).tasks[0].done, true);

  const chat = await enqueue({ kind: "ask", question: "Where is the statusLabel code?" });
  await until(async () => {
    const job = await getJob(chat.id);
    return job?.status === "running" && job.partial.includes("The status label");
  }, "a streamed partial chat reply");
  const reply = await waitForJob(chat.id, "completed");
  assert.match(reply.result.answer, /src\/status\.mjs:1/);
  assert.ok(reply.result.references.some(({ path, line }) => path === "src/status.mjs" && line === 1));
  assert.ok(seen[0].messages.some(({ content }) => content.includes("original status")));

  const check = await enqueue({ kind: "check", scheduledAt: Date.now() + 300_000 });
  assert.equal((await getJob(check.id)).status, "queued");
  assert.equal((await action(check.id, "cancel")).status, "cancelled");
  assert.equal((await action(check.id, "retry")).status, "queued");
  const checked = await waitForJob(check.id, "completed");
  assert.equal(checked.result.checks.checked, 4);
  assert.equal(checked.result.checks.passed, 3);
  assert.equal(checked.result.checks.errors[0].path, "src/syntax-error.mjs");

  const plan = await enqueue({ kind: "agent", role: "planner", question: "Plan a statusLabel change." });
  await waitForJob(plan.id, "completed");
  assert.ok((await call(path)).tasks.some(({ title, role }) => title === "Add a status regression check" && role === "debugger"));

  const developer = await enqueue({ kind: "agent", role: "developer", question: "Change statusLabel in src/status.mjs." });
  const pending = await waitForJob(developer.id, "awaiting_approval");
  assert.equal(pending.result.proposal.revision, indexed.snapshot.revision);
  assert.match(pending.result.proposal.diff, /ready status/);
  assert.equal(await readFile(source, "utf8"), projectTitle);
  const approved = await action(developer.id, "approve");
  assert.equal(approved.status, "completed");
  assert.equal(await readFile(join(approved.exportPath, "after", "src", "status.mjs"), "utf8"), revisedTitle);
  assert.match(await readFile(join(approved.exportPath, "proposal.diff"), "utf8"), /ready status/);
  assert.equal(await readFile(source, "utf8"), projectTitle);

  const future = await enqueue({ kind: "check", scheduledAt: Date.now() + 450_000 });
  await stop(running.child);
  await ready();
  const persistent = await call(path);
  assert.equal(persistent.snapshot.revision, indexed.snapshot.revision);
  assert.equal(persistent.memories[0].text, memory);
  assert.ok(persistent.conversations.some(({ id }) => id === chat.id));
  assert.ok(persistent.history.some(({ kind, jobId }) => kind === "approval" && jobId === developer.id));
  assert.equal((await getJob(future.id)).status, "queued");
  assert.equal((await getJob(developer.id)).status, "completed");
});
