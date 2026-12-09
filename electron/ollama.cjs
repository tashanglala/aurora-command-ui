const baseUrl = "http://127.0.0.1:11434";
const allowedPaths = new Set(["/api/tags", "/api/show", "/api/chat"]);
const maxRequestBytes = 512 * 1024;
const maxResponseBytes = 8 * 1024 * 1024;
const maxConcurrent = 4;

function createOllamaBridge() {
  const active = new Map();

  function release(id, request) {
    if (active.get(id) === request) active.delete(id);
  }

  async function stream(id, request, body, emit) {
    let size = 0;
    try {
      if (body) {
        for await (const data of body) {
          if (active.get(id) !== request) return;
          size += data.byteLength;
          if (size > maxResponseBytes) throw new Error("Ollama response exceeded the desktop limit.");
          emit({ id, type: "chunk", data });
        }
      }
      if (active.get(id) === request) emit({ id, type: "end" });
    } catch {
      if (active.get(id) === request) emit({ id, type: "error" });
    } finally {
      release(id, request);
    }
  }

  async function start(id, pathname, body, emit) {
    const isGet = pathname === "/api/tags";
    if (typeof id !== "string" || !/^[\w-]{1,80}$/.test(id) ||
        !allowedPaths.has(pathname) || active.has(id) ||
        (isGet ? body !== undefined : typeof body !== "string" || Buffer.byteLength(body) > maxRequestBytes)) {
      throw new Error("Invalid Ollama request.");
    }
    if (active.size >= maxConcurrent) throw new Error("Too many Ollama requests.");
    if (!isGet) {
      let payload;
      try { payload = JSON.parse(body); } catch { /* Handled by the validation below. */ }
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Invalid Ollama JSON body.");
    }

    const request = new AbortController();
    active.set(id, request);
    try {
      const response = await fetch(baseUrl + pathname, {
        method: isGet ? "GET" : "POST",
        headers: isGet ? undefined : { "Content-Type": "application/json" },
        body,
        redirect: "error",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(125_000)]),
      });
      setImmediate(() => { void stream(id, request, response.body, emit); });
      return { status: response.status, contentType: response.headers.get("Content-Type") || "" };
    } catch (error) {
      release(id, request);
      throw error;
    }
  }

  function cancel(id) {
    const request = active.get(id);
    if (!request) return;
    release(id, request);
    request.abort();
  }

  function cancelAll() {
    for (const id of active.keys()) cancel(id);
  }

  return { start, cancel, cancelAll };
}

module.exports = { createOllamaBridge };
