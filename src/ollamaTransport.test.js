import assert from "node:assert/strict";
import test from "node:test";
import { ollamaRequest } from "./ollamaTransport.js";

function installBridge(context, request) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  const listeners = new Set();
  const canceled = [];
  const bridge = {
    request(id, ...args) {
      bridge.id = id;
      return request(id, ...args);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    cancel: (id) => canceled.push(id),
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: { auroraOllama: bridge } });
  context.after(() => {
    if (original) Object.defineProperty(globalThis, "window", original);
    else delete globalThis.window;
  });
  return {
    bridge, listeners, canceled,
    emit(event) {
      for (const listener of listeners) listener({ id: bridge.id, ...event });
    },
  };
}

test("returns status and buffered IPC chunks even when they precede metadata", async (context) => {
  const payload = JSON.stringify({ model: "fixture" });
  const fixture = installBridge(context, (id, path, body) => {
    assert.equal(path, "/api/chat");
    assert.equal(body, payload);
    fixture.emit({ id: "different-request", type: "chunk", data: new TextEncoder().encode("unrelated") });
    fixture.emit({ type: "chunk", data: new TextEncoder().encode("local response") });
    fixture.emit({ type: "end" });
    return { status: 403, contentType: "text/plain" };
  });
  const response = await ollamaRequest("/api/chat", { method: "POST", body: payload });
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("content-type"), "text/plain");
  assert.equal(await response.text(), "local response");
  assert.equal(fixture.listeners.size, 0);
  assert.deepEqual(fixture.canceled, []);
});

test("aborts while waiting for native response metadata", async (context) => {
  const fixture = installBridge(context, () => new Promise(() => {}));
  const controller = new AbortController();
  const pending = ollamaRequest("/api/tags", { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.deepEqual(fixture.canceled, [fixture.bridge.id]);
  assert.equal(fixture.listeners.size, 0);
});

test("cancels a native request when a streaming reader is finished early", async (context) => {
  const fixture = installBridge(context, () => ({ status: 200, contentType: "application/x-ndjson" }));
  const response = await ollamaRequest("/api/chat");
  const reader = response.body.getReader();
  await reader.cancel();
  assert.deepEqual(fixture.canceled, [fixture.bridge.id]);
  assert.equal(fixture.listeners.size, 0);
});

test("errors a pending body read when the native stream fails", async (context) => {
  const fixture = installBridge(context, () => ({ status: 200, contentType: "application/json" }));
  const response = await ollamaRequest("/api/tags");
  const pending = response.text();
  fixture.emit({ type: "error" });
  await assert.rejects(pending, { name: "TypeError" });
  assert.equal(fixture.listeners.size, 0);
});

test("browser fallback stays on loopback and disables redirects", async (context) => {
  const signal = new AbortController().signal;
  const response = new Response(JSON.stringify({ models: [] }));
  const fetchMock = context.mock.method(globalThis, "fetch", async () => response);
  assert.equal(await ollamaRequest("/api/tags", { redirect: "follow", signal }), response);
  assert.deepEqual(fetchMock.mock.calls[0].arguments, [
    "http://127.0.0.1:11434/api/tags", { redirect: "error", signal },
  ]);
  await assert.rejects(ollamaRequest("@example.org/"), { name: "TypeError" });
  assert.equal(fetchMock.mock.callCount(), 1);
});
