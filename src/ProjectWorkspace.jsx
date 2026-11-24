import React, { useEffect, useId, useRef, useState } from "react";
import { BookOpen, Code2, ExternalLink, FileText, FolderGit2, RefreshCw, Search, Send, X } from "lucide-react";
import "./project-workspace.css";

const ROLES = [
  ["auto", "Automatic", "Aurora chooses a role based on the request."],
  ["planner", "Planner", "Break a goal into implementation steps and dependencies."],
  ["developer", "Developer", "Review the source and prepare a change for approval."],
  ["debugger", "Debugger", "Investigate errors and explain likely fixes."],
  ["security", "Security", "Review defensive controls in the indexed source."],
  ["devops", "DevOps", "Review build and deployment configuration."],
  ["memory", "Memory", "Summarize project context and development decisions."],
];
const TABS = [["chat", "Project chat"], ["source", "Source"], ["agents", "AI agents"], ["memory", "Memory"]];
const STATUS = {
  queued: "Queued", running: "Running", awaiting_approval: "Awaiting approval",
  completed: "Completed", failed: "Failed", cancelled: "Cancelled",
};
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function timestamp(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return null;
  return <time dateTime={date.toISOString()}>{dateFormat.format(date)}</time>;
}

function repositoryLink(project) {
  return typeof project.url === "string" && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(project.url) ? project.url : "";
}

function ProjectFacts({ health, model, snapshot }) {
  const models = (health?.ollama?.models || []).map((entry) => typeof entry === "string" ? entry : entry.name).filter(Boolean);
  let aiState = "Ollama status unknown";
  if (health?.ollama?.online === true) aiState = models.length ? "Ollama connected" : "No local models";
  if (health?.ollama?.online === false) aiState = "Ollama offline";
  const mode = health?.mode === "remote" ? "Remote worker" : "Local worker";
  let worker = "Checking workspace service";
  if (health) worker = health.available ? (health.workerOnline ? mode : "Worker offline") : "Workspace offline";
  return (
    <dl className="pw-facts" aria-label="Workspace status">
      <div>
        <dt>Execution</dt>
        <dd>{worker}</dd>
        {health?.machine && <dd className="pw-muted">{health.machine}{health.workerState === "running" ? " · Running a job" : ""}</dd>}
      </div>
      <div>
        <dt>AI engine</dt>
        <dd>{aiState}</dd>
        <dd className="pw-muted">{model || "Automatic model selection"}{model && health?.ollama?.online && !models.includes(model) ? " · Model unavailable" : ""}</dd>
      </div>
      <div>
        <dt>Indexed files</dt>
        <dd className="pw-stat">{snapshot?.files?.length ?? 0}</dd>
        {snapshot?.indexedAt && <dd className="pw-muted">Indexed {timestamp(snapshot.indexedAt)}</dd>}
      </div>
    </dl>
  );
}

function References({ references, onOpen }) {
  const files = (references || []).filter((item) => typeof item?.path === "string" && item.path);
  if (!files.length) return null;
  return (
    <div className="pw-references" aria-label="Source references">
      {files.map(({ path, line, endLine }, index) => (
        <button key={`${path}-${line}-${index}`} type="button" onClick={() => onOpen(path, line, endLine)}>
          <FileText size={14} aria-hidden="true" />
          <span>{path}{line ? `:${line}` : ""}{endLine > line ? `–${endLine}` : ""}</span>
        </button>
      ))}
    </div>
  );
}

function Architecture({ snapshot }) {
  const overview = snapshot?.overview;
  if (!overview) return null;
  const rows = [
    ["Languages", overview.languages], ["Frameworks", overview.frameworks], ["Dependencies", overview.dependencies],
  ].filter(([, values]) => values?.length);
  return (
    <details className="pw-architecture" open>
      <summary>Architecture and stack</summary>
      {rows.length > 0 && <dl>
        {rows.map(([label, values]) => (
          <div key={label}><dt>{label}</dt><dd>{values.join(", ")}</dd></div>
        ))}
      </dl>}
      {overview.notes?.length > 0 && <ul>{overview.notes.map((note, index) => <li key={index}>{note}</li>)}</ul>}
      {!rows.length && !overview.notes?.length && <p className="pw-muted">No stack was identified in this snapshot.</p>}
      {snapshot.revision && <p className="pw-muted">Revision <code title={snapshot.revision}>{snapshot.revision.slice(0, 12)}</code></p>}
    </details>
  );
}

function SourceViewer({ file, hits, query, onOpen }) {
  const cited = useRef(null);
  useEffect(() => {
    if (file?.state === "ready" && file.line) cited.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [file]);
  if (hits) {
    return (
      <div>
        <h3>Search results</h3>
        <p className="pw-muted">{hits.length} {hits.length === 1 ? "match" : "matches"} for “{query}”</p>
        {hits.length > 0 && <ul className="pw-results">
          {hits.map((hit, index) => <li key={`${hit.path || hit.title}-${hit.line}-${index}`}>
            <strong>{hit.title || hit.path || "Memory"}</strong>
            {hit.kind && <small>{hit.kind}</small>}
            {(hit.text || hit.excerpt) && <p className="pw-prose">{hit.text || hit.excerpt}</p>}
            {hit.path && <References references={[hit]} onOpen={onOpen} />}
          </li>)}
        </ul>}
      </div>
    );
  }
  if (!file) return <p className="pw-muted">Choose an indexed file or search the project to see matching passages.</p>;
  if (file.state === "loading") return <p role="status">Opening {file.path}…</p>;
  if (file.state === "error") return <p className="pw-error" role="alert">{file.error}</p>;
  const lines = file.text.split(/\r?\n/);
  return (
    <div>
      <h3 className="pw-file-title">{file.path}</h3>
      <p className="pw-muted">{lines.length} {lines.length === 1 ? "line" : "lines"} in the index</p>
      <div className="pw-code" tabIndex={0} aria-label={`Source code for ${file.path}`}>
        {lines.map((text, index) => {
          const number = index + 1;
          return (
            <div key={index} ref={number === file.line ? cited : undefined} className={number >= file.line && number <= file.endLine ? "pw-cited-line" : ""}>
              <span className="pw-line-number" aria-hidden="true">{number}</span><code>{text || "\u00a0"}</code>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DiffPreview({ diff }) {
  if (typeof diff !== "string" || !diff) return null;
  return (
    <div className="pw-diff" tabIndex={0} aria-label="Proposed Git diff">
      {diff.split(/\r?\n/).map((line, index) => (
        <code key={index} className={line.startsWith("+") && !line.startsWith("+++") ? "pw-added" : line.startsWith("-") && !line.startsWith("---") ? "pw-removed" : ""}>
          {line || "\u00a0"}
        </code>
      ))}
    </div>
  );
}

function JobTimeline({ jobs, busy, onAction, onOpen, onReview }) {
  return (
    <section className="pw-section" aria-label="Job history">
      <h3>Job history</h3>
      {jobs.length === 0 && <p className="pw-muted">Queued jobs and their results will appear here.</p>}
      <div className="pw-jobs">
        {jobs.map((job) => {
          const role = ROLES.find(([value]) => value === (job.result?.role || job.role))?.[1];
          const name = job.kind === "index" ? "Index source" : job.kind === "check" ? "Run source checks" : job.kind === "ask" ? "Project question" : role || "Agent job";
          const canCancel = ["queued", "running", "awaiting_approval"].includes(job.status);
          const canRetry = ["failed", "cancelled"].includes(job.status);
          return (
            <details key={job.id} className="pw-job" open={job.status === "awaiting_approval" || Boolean(job.exportPath) || undefined}>
              <summary><span>{name}</span><span className="pw-job-state" data-state={job.status}>{STATUS[job.status] || job.status || "Unknown"}</span></summary>
              <div className="pw-job-body">
                <p className="pw-muted">Queued {timestamp(job.createdAt)}{job.scheduledAt ? <> · Scheduled {timestamp(job.scheduledAt)}</> : null}</p>
                {job.question && <p className="pw-prose">{job.question}</p>}
                {job.error && <p className="pw-error">{job.error}</p>}
                {job.result?.answer && <p className="pw-prose">{job.result.answer}</p>}
                {job.status === "running" && job.partial && <pre className="pw-stream">{job.partial}</pre>}
                <References references={job.result?.references} onOpen={onOpen} />
                {job.result?.proposal?.diff && <>
                  <h4>Proposed changes</h4>
                  <DiffPreview diff={job.result.proposal.diff} />
                </>}
                {job.exportPath && <p className="pw-muted">Draft exported to <code>{job.exportPath}</code></p>}
                {job.log?.length > 0 && <ol className="pw-log" aria-label="Job log">
                  {job.log.map((item, index) => <li key={index}>{timestamp(item.at)}<span>{item.message}</span></li>)}
                </ol>}
                <div className="pw-actions">
                  {job.status === "awaiting_approval" && <>
                    <button type="button" className="pw-primary" disabled={busy} onClick={() => onReview(job)}>Review approval</button>
                    <button type="button" disabled={busy} onClick={() => onAction(job.id, "decline")}>Decline</button>
                  </>}
                  {canCancel && job.status !== "awaiting_approval" && <button type="button" disabled={busy} onClick={() => onAction(job.id, "cancel")}>Cancel job</button>}
                  {canRetry && <button type="button" disabled={busy} onClick={() => onAction(job.id, "retry")}>Retry job</button>}
                </div>
              </div>
            </details>
          );
        })}
      </div>
    </section>
  );
}

function ApprovalDialog({ job, busy, error, onDismiss, onApprove }) {
  const dialog = useRef(null);
  const title = useId();
  useEffect(() => {
    if (job && !dialog.current.open) dialog.current.showModal();
    if (!job && dialog.current.open) dialog.current.close();
  }, [job]);
  return (
    <dialog ref={dialog} className="pw-dialog" aria-labelledby={title} onClose={onDismiss}>
      {job && <>
        <header className="pw-dialog-header">
          <h3 id={title}>Approve a draft export?</h3>
          <button type="button" className="pw-icon-button" aria-label="Close approval" onClick={onDismiss}><X size={18} /></button>
        </header>
        <p>Approval writes the proposed changes to an isolated draft from the indexed snapshot. Review the diff before exporting.</p>
        <DiffPreview diff={job.result?.proposal?.diff} />
        {error && <p className="pw-error" role="alert">{error}</p>}
        <div className="pw-actions">
          <button type="button" onClick={onDismiss}>Keep reviewing</button>
          <button type="button" className="pw-primary" disabled={busy} onClick={() => onApprove(job.id)}>Approve draft export</button>
        </div>
      </>}
    </dialog>
  );
}

function ActiveProject({ project, health, model, jobs = [], onIndex, onAsk, onQueue, onJobAction, onFile, onLocalPath, onMemory, onSearch, onTask, onClose }) {
  const ids = useId();
  const [tab, setTab] = useState("chat");
  const [filter, setFilter] = useState("");
  const [searchMatches, setSearchMatches] = useState(null);
  const [file, setFile] = useState(null);
  const fileRequest = useRef(0);
  const [question, setQuestion] = useState("");
  const [folder, setFolder] = useState(project.localPath || "");
  const [memory, setMemory] = useState("");
  const [task, setTask] = useState("");
  const [role, setRole] = useState("auto");
  const [assignment, setAssignment] = useState("");
  const [schedule, setSchedule] = useState("");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [review, setReview] = useState("");

  const snapshot = project.snapshot;
  const files = snapshot?.files || [];
  const term = filter.trim();
  const matches = files.filter(({ path }) => path.toLowerCase().includes(term.toLowerCase()));
  const repoUrl = repositoryLink(project);
  const approval = jobs.find((job) => job.id === review && job.status === "awaiting_approval");
  const available = Boolean(health?.available);
  const canSubmit = available && !pending;
  const models = (health?.ollama?.models || []).map((entry) => typeof entry === "string" ? entry : entry.name);
  const modelReady = Boolean(health?.ollama?.online && (model ? models.includes(model) : models.length));
  const indexJob = jobs.find((job) => job.kind === "index" && ["queued", "running"].includes(job.status));
  const chatJobs = jobs.filter((job) => job.kind === "ask" && job.status !== "completed");
  const taskCount = project.tasks?.length || 0;
  const doneCount = (project.tasks || []).filter((item) => item.done).length;

  async function run(label, action, after) {
    setError("");
    setPending(label);
    try {
      const result = await action();
      after?.(result);
    } catch (failure) {
      setError(failure?.message || "The workspace could not complete this request.");
    } finally {
      setPending("");
    }
  }

  async function openFile(path, line = 0, endLine = line) {
    const request = ++fileRequest.current;
    setTab("source");
    setSearchMatches(null);
    setFile({ state: "loading", path });
    try {
      const result = await onFile(path);
      if (request === fileRequest.current) setFile({ state: "ready", path, text: result.text, line, endLine });
    } catch (failure) {
      if (request === fileRequest.current) setFile({ state: "error", path, error: failure?.message || "Unable to open this file." });
    }
  }

  function search(event) {
    event.preventDefault();
    if (!term) return;
    setTab("source");
    fileRequest.current += 1;
    setFile(null);
    setSearchMatches(null);
    run("Searching project", () => onSearch(term), (result) => setSearchMatches({ hits: result.hits || [], query: term }));
  }

  function moveTab(event, index) {
    const last = TABS.length - 1;
    let next;
    if (event.key === "ArrowLeft") next = index === 0 ? last : index - 1;
    if (event.key === "ArrowRight") next = index === last ? 0 : index + 1;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = last;
    if (next === undefined) return;
    event.preventDefault();
    setTab(TABS[next][0]);
    event.currentTarget.parentElement.children[next].focus();
  }

  function queue(event) {
    event.preventDefault();
    const text = assignment.trim();
    if (!text) return;
    const scheduledAt = schedule ? new Date(schedule).getTime() : undefined;
    if (schedule && !Number.isFinite(scheduledAt)) {
      setError("Choose a valid date and time for this job.");
      return;
    }
    run("Queuing agent job", () => onQueue({ kind: "agent", role, question: text, scheduledAt }), () => {
      setAssignment("");
      setSchedule("");
    });
  }

  function jobAction(id, action) {
    run(action === "approve" ? "Exporting draft" : "Updating job", () => onJobAction(id, action), () => {
      if (action === "approve" || action === "decline") setReview("");
    });
  }

  return (
    <section className="project-workspace" aria-labelledby={`${ids}-title`}>
      <header className="pw-header">
        <div className="pw-heading">
          <div className="pw-section-label"><FolderGit2 size={15} aria-hidden="true" /> Project workspace</div>
          <h2 id={`${ids}-title`}>{project.title || project.fullName || "Selected project"}</h2>
          {project.fullName && project.fullName !== project.title && <p className="pw-muted">{project.fullName}</p>}
        </div>
        <div className="pw-actions">
          {repoUrl && <a href={repoUrl} target="_blank" rel="noopener noreferrer">Open on GitHub <ExternalLink aria-hidden="true" size={14} /></a>}
          <button type="button" className="pw-primary" disabled={!canSubmit || !health.workerOnline || Boolean(indexJob)} onClick={() => run("Queuing repository index", onIndex)}>
            <RefreshCw size={16} aria-hidden="true" /> {indexJob ? `Index ${STATUS[indexJob.status].toLowerCase()}` : snapshot ? "Re-index source" : "Index source"}
          </button>
          {onClose && <button type="button" className="pw-icon-button" aria-label="Close project workspace" onClick={onClose}><X size={18} /></button>}
        </div>
      </header>

      <ProjectFacts health={health} model={model} snapshot={snapshot} />
      {health && !available && <p className="pw-notice" role="status">{health.error ? `${health.error} ` : ""}Start the workspace service with <code>npm run workspace</code> from the Aurora app folder.</p>}
      {health?.remoteConfigured && !health.workerOnline && <p className="pw-notice" role="status">The configured remote worker is offline. Jobs can run when that machine is available.</p>}
      {!snapshot && available && <p className="pw-notice">Choose <strong>Index source</strong> to read {project.localPath ? "your authorized local folder" : "the public repository’s default branch"} and prepare project answers.</p>}
      {pending && <p className="pw-notice" role="status">{pending}…</p>}
      {error && <p className="pw-notice pw-error" role="alert">{error}</p>}

      <div className="pw-layout">
        <aside className="pw-sidebar" aria-label="Indexed project">
          <h3>Source files</h3>
          <form className="pw-search" role="search" onSubmit={search}>
            <label htmlFor={`${ids}-search`}>Search project</label>
            <div className="pw-search-row">
              <input id={`${ids}-search`} type="search" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Files and memories" maxLength={400} />
              <button type="submit" className="pw-icon-button" aria-label="Search indexed content" disabled={!canSubmit || !term}><Search size={17} /></button>
            </div>
          </form>
          {matches.length > 0 ? (
            <ul className="pw-files">
              {matches.map(({ path }) => (
                <li key={path}><button type="button" aria-current={tab === "source" && !searchMatches && file?.path === path ? "true" : undefined} onClick={() => openFile(path)}><FileText size={15} aria-hidden="true" /><span>{path}</span></button></li>
              ))}
            </ul>
          ) : <p className="pw-muted">{files.length ? "No files match this filter." : "The source index is empty."}</p>}
          <Architecture snapshot={snapshot} />
          <details className="pw-local-folder">
            <summary>Local source folder</summary>
            {project.localPath && <p className="pw-muted">{project.localPath}</p>}
            <form className="pw-form" onSubmit={(event) => {
              event.preventDefault();
              if (folder.trim()) run("Saving local folder", () => onLocalPath(folder.trim()));
            }}>
              <label>Path on the worker<input value={folder} onChange={(event) => setFolder(event.target.value)} maxLength={1024} required /></label>
              <button type="submit" disabled={!canSubmit || !folder.trim()}>Use this folder</button>
            </form>
            <p className="pw-muted">Choose a path within the worker’s configured project roots, then index it.</p>
          </details>
        </aside>
        <div className="pw-work">
          <div className="pw-tabs" role="tablist" aria-label="Project workspace views">
            {TABS.map(([value, label], index) => (
              <button key={value} id={`${ids}-tab-${value}`} type="button" role="tab" aria-selected={tab === value} aria-controls={`${ids}-panel-${value}`} tabIndex={tab === value ? 0 : -1}
                onKeyDown={(event) => moveTab(event, index)} onClick={() => setTab(value)}>{label}</button>
            ))}
          </div>
          {TABS.map(([value]) => {
            return (
              <div key={value} className="pw-panel" id={`${ids}-panel-${value}`} role="tabpanel" aria-labelledby={`${ids}-tab-${value}`} hidden={tab !== value} tabIndex={0}>
                {tab === value && value === "source" && <SourceViewer file={file} query={searchMatches?.query} hits={searchMatches?.hits} onOpen={openFile} />}
                {tab === value && value === "chat" && <>
                  <h3>Ask about this project</h3>
                  <form className="pw-form" onSubmit={(event) => {
                    event.preventDefault();
                    if (question.trim()) run("Submitting question", () => onAsk(question.trim()), () => setQuestion(""));
                  }}>
                    <label>Question<textarea value={question} onChange={(event) => setQuestion(event.target.value)} rows={3} maxLength={4000} required placeholder="Explain the architecture and cite the entry points." /></label>
                    <button type="submit" className="pw-primary" disabled={!canSubmit || !modelReady || !files.length || !question.trim()}><Send size={15} aria-hidden="true" /> Ask Aurora</button>
                  </form>
                  {available && !modelReady && <p className="pw-muted">Start Ollama with an installed local model. Change the selected model under Aurora’s AI model in Second Brain.</p>}
                  {chatJobs.map((job) => <article key={job.id} className="pw-conversation">
                    <h4>{job.question}</h4>
                    <p className="pw-muted" role="status">{STATUS[job.status] || job.status}</p>
                    {job.partial && <pre className="pw-stream">{job.partial}</pre>}
                    {job.error && <p className="pw-error">{job.error}</p>}
                  </article>)}
                  {(project.conversations || []).slice().reverse().map((turn, index) => (
                    <article key={turn.id || index} className="pw-conversation">
                      <h4>{turn.question}</h4>
                      <p className="pw-prose">{turn.answer}</p>
                      <References references={turn.references} onOpen={openFile} />
                      <button type="button" disabled={!canSubmit} onClick={() => run("Saving conversation to memory", () => onMemory(
                        [turn.question, turn.answer, ...(turn.references || []).map(({ path, line }) => line ? `${path}:${line}` : path)].filter(Boolean).join("\n\n").slice(0, 12000),
                      ), () => setTab("memory"))}><BookOpen size={15} aria-hidden="true" /> Save to memory</button>
                    </article>
                  ))}
                </>}
                {tab === value && value === "agents" && <>
                  <h3>Assign a job</h3>
                  <form className="pw-form" onSubmit={queue}>
                    <div className="pw-form-row">
                      <label>Agent<select value={role} onChange={(event) => setRole(event.target.value)}>
                        {ROLES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                      </select></label>
                      <label>Run at <span className="pw-muted">(optional)</span><input type="datetime-local" value={schedule} onChange={(event) => setSchedule(event.target.value)} /></label>
                    </div>
                    <p className="pw-muted">{ROLES.find(([value]) => value === role)?.[2]}</p>
                    <label>Task<textarea rows={3} value={assignment} onChange={(event) => setAssignment(event.target.value)} maxLength={4000} required /></label>
                    <button type="submit" className="pw-primary" disabled={!canSubmit || !modelReady || !files.length || !assignment.trim()}>Queue agent job</button>
                  </form>
                  <button type="button" className="pw-run-checks" disabled={!canSubmit || !files.length}
                    onClick={() => run("Queuing source checks", () => onQueue({ kind: "check", role: "debugger", question: "Check the indexed source" }))}><Code2 size={16} aria-hidden="true" /> Run source checks</button>
                  <JobTimeline jobs={jobs} busy={!canSubmit} onAction={jobAction} onOpen={openFile} onReview={(job) => setReview(job.id)} />
                </>}
                {tab === value && value === "memory" && <>
                  <h3>Development tasks</h3>
                  {taskCount > 0 && <p className="pw-muted">{doneCount} of {taskCount} completed</p>}
                  <form className="pw-form" onSubmit={(event) => {
                    event.preventDefault();
                    if (task.trim()) run("Adding development task", () => onTask("add", { title: task.trim() }), () => setTask(""));
                  }}>
                    <label>Task title<input value={task} onChange={(event) => setTask(event.target.value)} required maxLength={180} /></label>
                    <button type="submit" disabled={!onTask || !canSubmit || !task.trim()}>Add task</button>
                  </form>
                  {project.tasks?.length > 0 ? <ul className="pw-task-list">
                    {project.tasks.map((item) => <li key={item.id}><label><input type="checkbox" checked={Boolean(item.done)} disabled={!onTask || !canSubmit}
                      onChange={() => run("Updating development task", () => onTask("toggle", { id: item.id }))} /> <span>{item.title}</span></label></li>)}
                  </ul> : <p className="pw-muted">Development tasks you add appear here.</p>}
                  <section className="pw-section">
                    <h3>Project memory</h3>
                    <form className="pw-form" onSubmit={(event) => {
                      event.preventDefault();
                      if (memory.trim()) run("Saving memory", () => onMemory(memory.trim()), () => setMemory(""));
                    }}>
                      <label>Decision or note<textarea rows={3} value={memory} onChange={(event) => setMemory(event.target.value)} maxLength={12000} required /></label>
                      <button type="submit" className="pw-primary" disabled={!canSubmit || !memory.trim()}>Save memory</button>
                    </form>
                    {project.memories?.length > 0 && <ul className="pw-results">
                      {project.memories.slice().reverse().map((item) => <li key={item.id}><p className="pw-prose">{item.text}</p><small>{timestamp(item.createdAt)}</small></li>)}
                    </ul>}
                  </section>
                </>}
              </div>
            );
          })}
        </div>
      </div>
      <ApprovalDialog job={approval} busy={!canSubmit} error={error} onDismiss={() => setReview("")} onApprove={(id) => {
        if (approval?.id === id) jobAction(id, "approve");
      }} />
    </section>
  );
}

export default function ProjectWorkspace(props) {
  if (props.project) return <ActiveProject key={props.project.id} {...props} />;
  return (
    <section className="project-workspace" aria-label="Project workspace">
      <header className="pw-header"><h2>Project workspace</h2>
        {props.onClose && <button type="button" className="pw-icon-button" aria-label="Close project workspace" onClick={props.onClose}><X size={18} /></button>}
      </header>
      <p className="pw-muted">{props.health?.available ? "Open a GitHub project from the graph to see its workspace." : props.health ? "Start the workspace service with npm run workspace from the Aurora app folder." : "Checking the workspace service…"}</p>
    </section>
  );
}
