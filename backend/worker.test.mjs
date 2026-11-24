import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import test from "node:test";
import { getOllamaStatus, pickChatModel, streamLocalChat } from "./ollama.mjs";
import { runWorkspaceJob, searchProject } from "./worker.mjs";

const project = {
  id: "example-project", title: "Example Project",
  snapshot: {
    revision: "revision-1",
    files: [{ path: "src/app.js", text: "export const projectStatus = 'healthy';\r\nexport const anotherValue = 2;\r\n" }],
    overview: { languages: ["JavaScript"], dependencies: [], notes: [] },
  },
  memories: [{ title: "Visual design decision", text: "Use cyan highlights in the dashboard." }],
  conversations: [{ question: "Which language?", answer: "JavaScript." }],
};

function fakeOllama(context, { chat, embed, tools = false, remote = false } = {}) {
  const original = globalThis.fetch;
  const origin = process.env.AURORA_OLLAMA_URL;
  const embedding = process.env.AURORA_EMBED_MODEL;
  process.env.AURORA_OLLAMA_URL = "http://127.0.0.1:11434";
  delete process.env.AURORA_EMBED_MODEL;
  globalThis.fetch = async (input, init) => {
    assert.equal(new URL(input).hostname, "127.0.0.1");
    assert.equal(init.redirect, "error");
    const body = init.body ? JSON.parse(init.body) : null;
    switch (new URL(input).pathname) {
      case "/api/tags": return Response.json({ models: [
        { name: "fixture:latest" }, { name: "nomic-embed-text:latest" }, { name: "model:cloud" },
        { name: "cloud-alias", remote_host: "https://example.test" },
      ] });
      case "/api/show": return Response.json({ capabilities: tools ? ["completion", "tools"] : ["completion"],
        ...(remote ? { remote_model: "fixture-cloud" } : {}) });
      case "/api/chat": return chat(body);
      case "/api/embed": return Response.json({ embeddings: embed(body.input) });
      default: throw new Error("Unexpected Ollama route");
    }
  };
  context.after(() => {
    globalThis.fetch = original;
    if (origin === undefined) delete process.env.AURORA_OLLAMA_URL;
    else process.env.AURORA_OLLAMA_URL = origin;
    if (embedding === undefined) delete process.env.AURORA_EMBED_MODEL;
    else process.env.AURORA_EMBED_MODEL = embedding;
  });
}

function reply(content) { return new Response(JSON.stringify({ message: { content }, done: true })); }

test("Ollama health filters remote aliases and model lookup refuses cloud models", async (context) => {
  fakeOllama(context, { remote: true });
  const status = await getOllamaStatus();
  assert.equal(status.online, true);
  assert.deepEqual(status.models, ["fixture:latest"]);
  assert.equal(status.embeddingModel, "nomic-embed-text:latest");
  await assert.rejects(pickChatModel("fixture"), /local models only/);
  await assert.rejects(pickChatModel("model:cloud"), /unavailable on this worker/);
});

test("streaming handles split UTF-8 and produces ordered chunks", async (context) => {
  const bytes = new TextEncoder().encode(`${JSON.stringify({ message: { content: "Café" }, done: false })}\n${JSON.stringify({ message: { content: " ready" }, done: true })}`);
  const split = bytes.findIndex((byte) => byte === 0xc3) + 1;
  fakeOllama(context, { chat: () => new Response(new ReadableStream({ start(controller) {
    controller.enqueue(bytes.slice(0, split));
    controller.enqueue(bytes.slice(split));
    controller.close();
  } })) });
  const chunks = [];
  const result = await streamLocalChat({ model: "fixture:latest", messages: [], onChunk: (chunk) => chunks.push(chunk) });
  assert.equal(result.answer, "Café ready");
  assert.deepEqual(chunks, ["Café", " ready"]);
});

test("search returns source lines and memories, and existing project vectors can rank a synonymous query", async (context) => {
  fakeOllama(context, { embed: (inputs) => inputs.map(() => [0.5, 1]) });
  const lexical = await searchProject(project, "projectStatus");
  assert.equal(lexical[0].path, "src/app.js");
  assert.equal(lexical[0].line, 1);
  assert.ok((await searchProject(project, "cyan dashboard")).some(({ source }) => source === "memory"));
  assert.equal((await searchProject(project, "synonymous")).length, 0);
  const embeddingSnapshot = { ...project.snapshot, retrieval: { model: "nomic-embed-text:latest", vectors: [{ path: "src/app.js", line: 1, endLine: 2, vector: [0.5, 1] }] } };
  const semantic = await searchProject({ ...project, snapshot: embeddingSnapshot }, "synonymous");
  assert.ok(semantic.some(({ path }) => path === "src/app.js"));
});

test("tool calls read only exact indexed paths and replies carry backend references", async (context) => {
  let chatCount = 0;
  fakeOllama(context, { tools: true, chat(body) {
    if (++chatCount === 1) {
      assert.deepEqual(body.tools.map(({ function: tool }) => tool.name), ["read_project_file"]);
      return new Response(JSON.stringify({ done: true, message: { tool_calls: [
        { function: { name: "read_project_file", arguments: { path: "src/app.js", line: 1, endLine: 1000 } } },
        { function: { name: "read_project_file", arguments: { path: "../../secret", line: 1, endLine: 2 } } },
      ] } }));
    }
    const toolResults = body.messages.filter(({ role }) => role === "tool").map(({ content }) => JSON.parse(content));
    assert.match(toolResults[0].excerpt, /projectStatus/);
    assert.match(toolResults[1].error, /outside the indexed project/);
    return reply("See [src/app.js:1].");
  } });
  const result = await runWorkspaceJob({ kind: "ask", role: "auto", question: "How does projectStatus work?" }, project);
  assert.equal(result.answer, "See [src/app.js:1].");
  assert.ok(result.references.some(({ path, line }) => path === "src/app.js" && line === 1));
});

test("developer diffs bind to the current revision and preserve exact line endings", async (context) => {
  fakeOllama(context, { chat: (input) => input.format ? reply(JSON.stringify({ summary: "Change status wording", path: "src/app.js", line: 1, endLine: 1,
    replacement: "export const projectStatus = 'ready';" })) : reply("Rename the displayed [src/app.js:1] status.") });
  const result = await runWorkspaceJob({ kind: "agent", role: "developer", question: "Change projectStatus in src/app.js" }, project);
  assert.equal(result.proposal.revision, "revision-1");
  assert.equal(result.proposal.changes[0].before, "export const projectStatus = 'healthy';\r\n");
  assert.equal(result.proposal.changes[0].after, "export const projectStatus = 'ready';\r\n");
  assert.match(result.proposal.diff, /@@ -1,1 \+1,1 @@/);
  const redacted = { ...project, snapshot: { ...project.snapshot, files: project.snapshot.files.map((file) => ({ ...file, redacted: true })) } };
  assert.equal((await runWorkspaceJob({ kind: "agent", role: "developer", question: "Change projectStatus" }, redacted)).proposal, undefined);
});

test("planner emits distinct checklist items with supported roles", async (context) => {
  fakeOllama(context, { chat: ({ format }) => format ? reply(JSON.stringify({ tasks: [
    { title: "  Verify the status label  ", role: "debugger" }, { title: "verify the status label", role: "developer" }, { title: "Other", role: "unknown" },
  ] })) : reply("Verify the dashboard status label before improving it.") });
  const result = await runWorkspaceJob({ kind: "agent", role: "planner", question: "Plan dashboard improvements" }, project);
  assert.deepEqual(result.tasks, [{ title: "Verify the status label", role: "debugger" }]);
});

test("isolated worker parses JavaScript and JSON without executing the project", { timeout: 10_000 }, async () => {
  const child = fork(new URL("./worker.mjs", import.meta.url), [], { execArgv: [], windowsHide: true, stdio: ["ignore", "ignore", "ignore", "ipc"] });
  const terminal = new Promise((resolve) => child.on("message", (message) => {
    if (message.type === "complete" || message.type === "failed") resolve(message);
  }));
  const exited = once(child, "exit");
  child.send({ type: "run", job: { kind: "check" }, project: { snapshot: { files: [
    { path: "valid.cjs", text: "throw new Error('This source must never execute.');" },
    { path: "invalid.mjs", text: "export const invalid = ;" },
    { path: "valid.json", text: "{\"ok\":true}" },
  ] } } });
  const result = await terminal;
  assert.equal(result.type, "complete");
  assert.equal(result.result.checks.checked, 3);
  assert.equal(result.result.checks.passed, 2);
  assert.equal(result.result.checks.errors[0].path, "invalid.mjs");
  assert.deepEqual(await exited, [0, null]);
});

test("offline jobs decline remote indexing before a network request", async () => {
  await assert.rejects(runWorkspaceJob({ kind: "index" }, { fullName: "example/repo" }, { allowNetwork: false }), /Offline indexing requires/);
});
