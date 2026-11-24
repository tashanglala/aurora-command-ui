import { useEffect, useRef, useState } from "react";
import { githubProjectUrl } from "./githubBrain.js";

const remoteConfigured = typeof __AURORA_REMOTE_WORKSPACE__ !== "undefined" && __AURORA_REMOTE_WORKSPACE__;
const workspaceOffline = {
  available: false, workerOnline: false, mode: remoteConfigured ? "remote" : "local", remoteConfigured,
  error: remoteConfigured ? "The remote workspace is unreachable." : "The local workspace service is stopped or unreachable.",
};

async function request(path, { body, signal } = {}) {
  const headers = { "X-Aurora-Workspace": "1" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let response;
  const timeout = AbortSignal.timeout(path.endsWith("/search") ? 30000 : 12000);
  try {
    response = await fetch(`/api/workspace/${path}`, {
      method: body === undefined ? "GET" : "POST", headers, signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store", redirect: "error",
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(workspaceOffline.error);
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || workspaceOffline.error);
  return result;
}

function librariesForJob(items) {
  return [...items.filter((item) => item.enabled && item.kind === "skill"), ...items.filter((item) => item.enabled && item.kind === "note")]
    .slice(0, 8).map(({ title, body, kind }) => ({ title, body: body.slice(0, 1800), kind }));
}

export function classifyProjectCommand(normalized) {
  const command = normalized.replace(/^(?:(?:hey|ok|okay) )?aurora\b[ :-]*/, "");
  const agent = command.match(/^(?:assign|ask|queue) (?:the )?(planner|developer|debugger|security|devops|memory) agent(?: to)? (.+)$/);
  if (agent) return { kind: "agent", role: agent[1] };
  if (/^(?:please )?run (?:the |my )?(?:available )?(?:tests?|checks?)(?:\b|$)/.test(command)) return { kind: "check", role: "debugger" };
  if (/\b(?:review|audit) (?:the )?security (?:of|for) (?:this|my|the selected) (?:project|app(?:lication)?|repo(?:sitory)?)\b/.test(command)) {
    return { kind: "agent", role: "security" };
  }
  if (/^(?:please )?(?:analy[sz]e|explain|describe|review|summari[sz]e|plan|what|where|how)\b.*\b(?:this|the selected) (?:project|app(?:lication)?|repo(?:sitory)?)\b/.test(command) ||
      /^(?:check|investigate|explain|debug|diagnose) (?:why )?(?:my |the )?(?:login|build|error|test)\b/.test(command)) {
    return { kind: "ask", role: "auto" };
  }
  return null;
}

export function useProjectWorkspace({ active, model, items }) {
  const [selection, setSelection] = useState(null);
  const [project, setProject] = useState(null);
  const [health, setHealth] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [graph, setGraph] = useState([]);
  const [error, setError] = useState("");
  const key = useRef(null);
  const modelRef = useRef(model);
  modelRef.current = model;
  const connected = health?.available;

  function select(note) {
    const url = githubProjectUrl(note);
    if (!url) return;
    const fullName = note.source.fullName;
    if (key.current === fullName) return;
    key.current = fullName;
    setSelection({ title: note.title, fullName, url });
    setProject(null);
    setError("");
    setJobs([]);
  }

  function close() {
    key.current = null;
    setSelection(null);
    setProject(null);
    setJobs([]);
    setError("");
  }

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let timer;
    async function poll() {
      try {
        const status = await request("health", { signal: controller.signal });
        if (controller.signal.aborted) return;
        setHealth({ ...status, remoteConfigured });
        const result = await request("projects", { signal: controller.signal });
        if (!controller.signal.aborted) {
          const next = result.projects || [];
          setGraph((previous) => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
        }
      } catch {
        if (!controller.signal.aborted) setHealth(workspaceOffline);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 4000);
      }
    }
    poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active]);

  useEffect(() => {
    if (!active || !selection || !connected) return;
    const controller = new AbortController();
    let timer;
    let fingerprint;
    async function poll(id) {
      try {
        const current = await request(`projects/${id}/jobs`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setJobs(current.jobs);
        const next = current.jobs.map((job) => `${job.id}:${job.status}`).join("|");
        if (next !== fingerprint) {
          const updated = await request(`projects/${id}`, { signal: controller.signal });
          if (controller.signal.aborted) return;
          setProject(updated);
          fingerprint = next;
        }
        setError("");
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure.message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(() => poll(id), 850);
      }
    }
    request("projects", { body: selection, signal: controller.signal }).then((registered) => {
      if (controller.signal.aborted) return;
      setProject(registered);
      poll(registered.id);
    }).catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active, selection, connected]);

  function pathFor(action) {
    if (!project?.id || !connected) throw new Error(workspaceOffline.error);
    return `projects/${project.id}/${action}`;
  }

  async function postProject(action, input) {
    const selectedKey = key.current;
    const updated = await request(pathFor(action), { body: input });
    if (key.current === selectedKey) setProject(updated);
    return updated;
  }

  async function queue(input) {
    const selectedKey = key.current;
    const result = await request(pathFor("jobs"), { body: {
      ...input,
      model: modelRef.current,
      library: !remoteConfigured && ["ask", "agent"].includes(input.kind) ? librariesForJob(items) : [],
    } });
    if (key.current === selectedKey) setJobs((current) => current.some((job) => job.id === result.id) ? current : [result, ...current]);
    return result;
  }

  async function search(query) {
    const result = await request(pathFor("search"), { body: { query, library: remoteConfigured ? [] : librariesForJob(items) } });
    const words = query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [];
    const notes = items.map((entry) => {
      const content = `${entry.title} ${entry.tags.join(" ")} ${entry.body}`.toLowerCase();
      const score = words.filter((word) => content.includes(word)).length;
      return { entry, score };
    }).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).slice(0, 5).map(({ entry }) => ({
      kind: "library", title: entry.title, text: entry.body.slice(0, 380),
    }));
    return { hits: [...result.hits.map((hit) => ({ ...hit, text: hit.excerpt, kind: hit.source })), ...notes] };
  }

  return {
    select, close, selection, health: error && health ? { ...health, error } : health, graph,
    props: {
      project: project || (selection ? { ...selection, snapshot: null, memories: [], conversations: [], tasks: [], history: [] } : null),
      health: error && health ? { ...health, error } : health, model, jobs,
      onClose: close,
      onIndex: () => queue({ kind: "index" }),
      onAsk: (question) => queue({ kind: "ask", question }),
      onQueue: queue,
      onJobAction: async (id, action) => {
        const selectedKey = key.current;
        const updated = await request(pathFor(`jobs/${encodeURIComponent(id)}/${action}`), { body: {} });
        if (key.current === selectedKey) setJobs((current) => current.map((job) => job.id === id ? updated : job));
      },
      onFile: async (file) => request(pathFor(`file?path=${encodeURIComponent(file)}`)),
      onLocalPath: (path) => postProject("local", { path }),
      onMemory: (text) => postProject("memories", { text }),
      onTask: (action, fields) => postProject("tasks", { ...fields, action }),
      onSearch: search,
    },
  };
}
