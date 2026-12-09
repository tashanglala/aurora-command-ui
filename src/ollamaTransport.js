const OLLAMA_ORIGIN = "http://127.0.0.1:11434";
const EMPTY_BODY_STATUSES = new Set([204, 205, 304]);

function requestThroughBridge(bridge, pathname, { body, signal }) {
  signal?.throwIfAborted();
  const id = crypto.randomUUID();

  return new Promise((resolve, reject) => {
    let streamController;
    let unsubscribe;
    let finished = false;
    let requested = false;

    function cleanup() {
      if (finished) return false;
      finished = true;
      unsubscribe?.();
      signal?.removeEventListener("abort", abort);
      return true;
    }

    function cancelNativeRequest() {
      if (requested) {
        try { bridge.cancel(id); } catch { /* The window may already have closed. */ }
      }
    }

    function fail(error, cancelNative = false) {
      if (cleanup()) {
        streamController.error(error);
        if (cancelNative) cancelNativeRequest();
      }
      reject(error);
    }

    function abort() {
      fail(signal.reason, true);
    }

    const stream = new ReadableStream({
      start(controller) { streamController = controller; },
      cancel() {
        if (cleanup()) cancelNativeRequest();
      },
    });

    try {
      unsubscribe = bridge.subscribe((event) => {
        if (finished || event.id !== id) return;
        if (event.type === "chunk") streamController.enqueue(event.data);
        if (event.type === "end" && cleanup()) streamController.close();
        if (event.type === "error") fail(new TypeError("Local Ollama connection failed."));
      });
      signal?.addEventListener("abort", abort, { once: true });
      signal?.throwIfAborted();

      requested = true;
      Promise.resolve(bridge.request(id, pathname, body)).then(({ status, contentType }) => {
        signal?.throwIfAborted();
        const headers = contentType ? { "Content-Type": contentType } : undefined;
        const responseBody = EMPTY_BODY_STATUSES.has(status) ? null : stream;
        if (responseBody === null && cleanup()) cancelNativeRequest();
        resolve(new Response(responseBody, { status, headers }));
      }).catch((error) => fail(error, true));
    } catch (error) {
      fail(error, true);
    }
  });
}

export async function ollamaRequest(pathname, init = {}) {
  if (!pathname.startsWith("/")) throw new TypeError("Expected a local Ollama request path.");
  const bridge = globalThis.window?.auroraOllama;
  if (bridge) return requestThroughBridge(bridge, pathname, init);
  return fetch(`${OLLAMA_ORIGIN}${pathname}`, { ...init, redirect: "error" });
}
