const MODEL_NAME = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/;
const EMBEDDING_NAME = /(?:^|\/)(?:embeddinggemma|nomic-embed-text|mxbai-embed-large|bge-m3|snowflake-arctic-embed)(?::|$)/i;

function ollamaOrigin() {
  let url;
  try {
    url = new URL(process.env.AURORA_OLLAMA_URL || "http://127.0.0.1:11434");
  } catch {
    throw new Error("Set AURORA_OLLAMA_URL to an HTTP loopback address.");
  }
  if (url.protocol !== "http:" || !["127.0.0.1", "[::1]"].includes(url.hostname) ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Set AURORA_OLLAMA_URL to an HTTP loopback address, such as http://127.0.0.1:11434.");
  }
  return url.origin;
}

function remoteModel(details) {
  const name = details?.name || details?.model;
  return Boolean(details?.remote_host || details?.remote_model || (typeof name === "string" && /(?:[:\-]cloud)(?:[:/]|$)/i.test(name)));
}

async function request(path, { body, signal, timeout = 5_000 } = {}) {
  const timeoutSignal = AbortSignal.timeout(timeout);
  const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
  let response;
  try {
    response = await fetch(`${ollamaOrigin()}${path}`, {
      signal: requestSignal,
      redirect: "error",
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    if (timeoutSignal.aborted) throw new Error("Ollama did not respond within the time limit.");
    if (/^Set AURORA_OLLAMA_URL/.test(error?.message || "")) throw error;
    throw new Error("Could not reach local Ollama. Start Ollama on the worker machine and try again.");
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    if (response.status === 404) throw new Error("The selected Ollama model or API route is unavailable. Check your local models and Ollama version.");
    throw new Error(`Ollama returned HTTP ${response.status}. Check the selected model and the Ollama logs.`);
  }
  return response;
}

async function listModels(signal) {
  const response = await request("/api/tags", { signal });
  const { models } = await response.json();
  if (!Array.isArray(models)) throw new Error("Local Ollama returned an unreadable model list.");
  return [...new Set(models.filter((model) => !remoteModel(model))
    .map((model) => model?.name || model?.model).filter((name) => typeof name === "string" && MODEL_NAME.test(name)))];
}

function selectEmbeddingModel(models) {
  const configured = process.env.AURORA_EMBED_MODEL?.trim();
  return configured ? models.find((name) => name === configured || name === `${configured}:latest`) || null
    : models.find((name) => EMBEDDING_NAME.test(name)) || null;
}

export async function getOllamaStatus({ signal } = {}) {
  try {
    const address = ollamaOrigin();
    const models = await listModels(signal);
    const embeddingModel = selectEmbeddingModel(models);
    const chatModels = models.filter((name) => name !== embeddingModel && !EMBEDDING_NAME.test(name));
    return { online: true, models: chatModels, defaultModel: chatModels[0] || null, embeddingModel, address };
  } catch (error) {
    return { online: false, models: [], defaultModel: null, embeddingModel: null, error: error.message };
  }
}

export async function inspectLocalModel(name, signal) {
  if (!MODEL_NAME.test(name || "") || remoteModel({ name })) throw new Error("Choose an installed local Ollama model.");
  const response = await request("/api/show", { body: { model: name }, signal });
  const details = await response.json();
  if (remoteModel(details)) throw new Error("Project data is available to local models only.");
  return details;
}

export async function pickChatModel(requested, signal) {
  const status = await getOllamaStatus({ signal });
  signal?.throwIfAborted();
  if (!status.online) throw new Error(status.error);
  const model = requested ? status.models.find((name) => name === requested || name === `${requested}:latest`) : status.defaultModel;
  if (!model) throw new Error(requested ? `The selected local Ollama model ${requested} is unavailable on this worker.` : "Install a local chat model with Ollama and try again.");
  const details = await inspectLocalModel(model, signal);
  if (details.capabilities?.includes("embedding") && !details.capabilities.includes("completion")) {
    throw new Error(`${model} generates embeddings. Select a local chat model for project replies.`);
  }
  return { model, details };
}

async function* records(body) {
  if (!body) throw new Error("Ollama returned an empty response stream.");
  const decoder = new TextDecoder();
  let pending = "";
  for await (const chunk of body) {
    pending += decoder.decode(chunk, { stream: true });
    let newline;
    while ((newline = pending.indexOf("\n")) >= 0) {
      const line = pending.slice(0, newline).trim();
      pending = pending.slice(newline + 1);
      if (line.length > 1_000_000) throw new Error("Ollama returned an excessively large response record.");
      if (line) yield JSON.parse(line);
    }
    if (pending.length > 1_000_000) throw new Error("Ollama returned an excessively large response record.");
  }
  pending += decoder.decode();
  if (pending.trim()) yield JSON.parse(pending);
}

export async function streamLocalChat({ model, messages, tools, format, signal, onChunk, maxTokens = 900 }) {
  const response = await request("/api/chat", {
    signal,
    timeout: 4 * 60_000,
    body: { model, messages, stream: true, tools, format, options: { temperature: format ? 0 : 0.2, num_predict: maxTokens } },
  });
  let answer = "";
  let done = false;
  const toolCalls = [];
  for await (const record of records(response.body)) {
    if (record.error) throw new Error("Ollama could not finish the reply. Check the selected model and the Ollama logs.");
    if (remoteModel({ remote_host: record.remote_host, remote_model: record.remote_model })) throw new Error("Ollama reported a remote model for a local request.");
    const chunk = record.message?.content;
    if (typeof chunk === "string" && chunk) {
      answer += chunk;
      if (answer.length > 30_000) throw new Error("The model reply exceeded the workspace limit.");
      onChunk?.(chunk);
    }
    if (Array.isArray(record.message?.tool_calls)) {
      toolCalls.push(...record.message.tool_calls.slice(0, Math.max(0, 4 - toolCalls.length)));
    }
    if (record.done === true) { done = true; break; }
  }
  if (!done) throw new Error("Ollama closed the response before finishing.");
  if (!answer.trim() && !toolCalls.length) throw new Error("Ollama returned an empty reply. Try a different local chat model.");
  return { answer: answer.trim(), toolCalls };
}

export async function embedLocal(model, input, { signal, verify = true } = {}) {
  if (verify) await inspectLocalModel(model, signal);
  const response = await request("/api/embed", { body: { model, input, truncate: true }, signal, timeout: 75_000 });
  const { embeddings } = await response.json();
  const dimensions = embeddings?.[0]?.length;
  if (!Array.isArray(embeddings) || embeddings.length !== input.length || !dimensions || dimensions > 8192 ||
      !embeddings.every((vector) => Array.isArray(vector) && vector.length === dimensions && vector.every(Number.isFinite))) {
    throw new Error("Ollama returned unreadable embeddings for project search.");
  }
  return embeddings;
}
