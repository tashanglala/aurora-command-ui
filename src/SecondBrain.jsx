import React, { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Copy, Download, ExternalLink, FileUp, GitBranch, Plus, Search, Workflow, X } from "lucide-react";
import { BODY_LIMIT, TITLE_LIMIT, normalizeTags } from "./brain.js";
import { buildBrainHandoff, buildSkillHandoff, parseBrainSkill } from "./brainHandoff.js";
import BrainMap from "./BrainMap.jsx";
import { exampleEntries } from "./brainExample.js";
import { ENTRY_LIMIT } from "./brainGraph.js";
import { githubProjectUrl } from "./githubBrain.js";
import "./second-brain.css";

const emptyEntry = { title: "", body: "", tags: [], kind: "note", enabled: false };
const formatKind = (kind) => kind === "skill" ? "Skill" : "Note";

function downloadMarkdown(filename, content) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function BrainEditor({ entry, error, onSave, onDelete, onCancel }) {
  const [draft, setDraft] = useState(entry);
  const [tags, setTags] = useState(entry.tags.join(", "));
  const [removing, setRemoving] = useState(false);
  const setField = (key, value) => setDraft((current) => ({ ...current, [key]: value }));
  return (
    <form className="brain-editor" onSubmit={(event) => {
      event.preventDefault();
      onSave({ ...draft, title: draft.title.trim(), tags: normalizeTags(tags) });
    }}>
      <h3>{entry.id ? `Edit ${entry.kind}` : "New entry"}</h3>
      <label>Entry type<select value={draft.kind} onChange={(event) => setDraft((current) => ({ ...current, kind: event.target.value, enabled: false }))}>
        <option value="note">Note</option><option value="skill">Skill</option>
      </select></label>
      <label>Title<input value={draft.title} onChange={(event) => setField("title", event.target.value)} maxLength={TITLE_LIMIT} required autoFocus /></label>
      <label>Tags <span>(optional, separated by commas)</span><input value={tags} onChange={(event) => setTags(event.target.value)} maxLength={270} /></label>
      <label>{draft.kind === "skill" ? "Workflow instructions" : "Note"}<textarea value={draft.body} onChange={(event) => setField("body", event.target.value)} maxLength={BODY_LIMIT} rows={7} required aria-describedby="brain-link-hint" /></label>
      <p className="brain-editor-hint" id="brain-link-hint">Link another entry with <code>[[Title]]</code>.</p>
      <label className="brain-check"><input type="checkbox" checked={Boolean(draft.enabled)} onChange={(event) => setField("enabled", event.target.checked)} />
        <span>{draft.kind === "skill" ? "Use this workflow in Aurora’s AI replies" : "Let Aurora recall this note when relevant"}</span>
      </label>
      {error && <p className="brain-error" role="alert">{error}</p>}
      <div className="brain-actions">
        <button type="submit" className="brain-primary">Save {draft.kind}</button>
        <button type="button" onClick={onCancel}>Cancel</button>
        {entry.id && !removing && <button type="button" onClick={() => setRemoving(true)}>Delete</button>}
      </div>
      {removing && <div className="brain-delete"><p>Delete “{entry.title}” from this library?</p><div className="brain-actions">
        <button type="button" onClick={onDelete}>Delete {entry.kind}</button><button type="button" onClick={() => setRemoving(false)}>Keep {entry.kind}</button>
      </div></div>}
    </form>
  );
}

function EntryList({ entries, selected, onSelect }) {
  return <ul className="brain-entries">{entries.map((item) => {
    const Icon = item.kind === "skill" ? Workflow : githubProjectUrl(item) ? GitBranch : BookOpen;
    return <li key={item.id}>
      <button type="button" aria-pressed={item.id === selected} onClick={() => onSelect(item.id)}>
        <Icon size={16} aria-hidden="true" />
        <span><strong>{item.title}</strong><small>{item.tags.join(" · ") || formatKind(item.kind)}</small></span>
      </button>
    </li>;
  })}</ul>;
}

export default function SecondBrain({ items, onChange, model, models, modelStatus, refreshModels, changeModel, githubPanel, githubImport, onImportGithub,
  projectGraph, onSelectProject }) {
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState(null);
  const [editing, setEditing] = useState(null);
  const [included, setIncluded] = useState([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [handoffMessage, setHandoffMessage] = useState("");
  const detail = useRef(null);
  const example = !items.length;
  const graphEntries = useMemo(() => {
    if (example) return exampleEntries;
    const byRepo = new Map(projectGraph.map((project) => [project.fullName.toLowerCase(), project]));
    return items.map((item) => {
      if (!githubProjectUrl(item)) return item;
      const project = byRepo.get(item.source.fullName.toLowerCase());
      if (!project) return item;
      const tags = [
        ...item.tags, ...(project.overview?.languages || []).slice(0, 4), ...(project.overview?.frameworks || []).slice(0, 5),
        ...project.agentRoles.map((role) => `${role} agent`),
      ].map((tag) => tag.trim().toLowerCase()).filter(Boolean);
      return { ...item, tags: [...new Set(tags)] };
    });
  }, [items, example, projectGraph]);
  const search = query.trim().toLowerCase();
  const entries = useMemo(() => search ? graphEntries.filter((item) => [item.title, item.body, item.kind, ...item.tags]
    .some((value) => value.toLowerCase().includes(search))) : graphEntries, [graphEntries, search]);
  const matches = useMemo(() => search ? new Set(entries.map((item) => item.id)) : null, [entries, search]);
  const mapEntries = useMemo(() => {
    if (graphEntries.length <= ENTRY_LIMIT) return graphEntries;
    const selectedIndex = graphEntries.findIndex((item) => item.id === selection?.entryId);
    const outsideView = selectedIndex >= ENTRY_LIMIT ? graphEntries[selectedIndex].id : null;
    if (!outsideView && !matches?.size) return graphEntries;
    const favored = (item) => item.id === outsideView || matches?.has(item.id);
    return [...graphEntries.filter(favored), ...graphEntries.filter((item) => !favored(item))];
  }, [graphEntries, matches, selection?.entryId]);
  const entry = (example ? exampleEntries : items).find((item) => item.id === selection?.entryId);
  const displayTags = graphEntries.find((item) => item.id === selection?.entryId)?.tags || [];
  const repoUrl = githubProjectUrl(entry);
  const related = selection?.tag ? graphEntries.filter((item) =>
    item.tags.some((tag) => tag.trim().toLowerCase() === selection.tag)) : [];
  const handoff = items.filter((item) => included.includes(item.id));

  function select(next) {
    setSelection(next);
    setEditing(null);
    setError("");
    setMessage("");
    if (next?.entryId || !next) {
      const selected = items.find((item) => item.id === next?.entryId);
      onSelectProject(githubProjectUrl(selected) ? selected : null);
    }
  }

  function revealSelection(next) {
    select(next);
    if (window.matchMedia("(max-width: 870px)").matches) detail.current?.scrollIntoView({ block: "nearest" });
  }

  function saveEntry(draft) {
    setError("");
    if (!draft.title || !draft.body.trim() || draft.title.length > TITLE_LIMIT || draft.body.length > BODY_LIMIT) {
      setError(`Enter a title up to ${TITLE_LIMIT} characters and content up to ${BODY_LIMIT.toLocaleString()} characters.`);
      return;
    }
    const saved = { ...draft, id: draft.id || crypto.randomUUID() };
    try {
      onChange(draft.id ? items.map((item) => item.id === draft.id ? saved : item) : [saved, ...items]);
      select({ entryId: saved.id });
      setQuery("");
      setMessage(`${formatKind(saved.kind)} saved.`);
    } catch (failure) {
      setError(failure.message);
    }
  }

  async function importEntry(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setMessage("");
    try {
      if (file.size > BODY_LIMIT * 4) throw new Error("Choose a smaller Markdown or text file.");
      const content = (await file.text()).replace(/^\uFEFF/, "");
      if (!content.trim()) throw new Error("The selected file is empty.");
      const filename = file.name.replace(/\.(?:md|txt)$/i, "");
      const header = content.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/)?.[1] || "";
      const skill = /^skill$/i.test(filename) || (/^name[ \t]*:/m.test(header) && /^description[ \t]*:/m.test(header));
      const imported = skill ? parseBrainSkill(content) : { title: filename, body: content };
      setEditing({ ...emptyEntry, ...imported, title: imported.title.slice(0, TITLE_LIMIT), kind: skill ? "skill" : "note", enabled: false });
      setMessage("Imported as a draft. Review the content, then save it.");
    } catch (failure) {
      setError(failure.message || "Aurora couldn't read this file.");
    }
  }

  async function copyHandoff() {
    try {
      await navigator.clipboard.writeText(buildBrainHandoff(handoff));
      setHandoffMessage("Context copied. Paste it into the agent you want to use.");
    } catch {
      setHandoffMessage("Aurora couldn't copy to the clipboard. Download the context instead.");
    }
  }

  return (
    <section className="brain-workspace" aria-labelledby="brain-title">
      <header className="brain-title-row">
        <div><h1 id="brain-title">Second Brain</h1><p>{items.length ? `${items.length} saved ${items.length === 1 ? "entry" : "entries"}` : "Your notes, skills, and the links between them."}</p></div>
        <div className="brain-actions">
          <button type="button" disabled={githubImport.busy} onClick={onImportGithub}><GitBranch size={16} aria-hidden="true" /> Import GitHub projects</button>
          <label className="brain-import"><FileUp size={16} aria-hidden="true" /> Import file<input type="file" accept=".md,.txt,text/markdown,text/plain" onChange={importEntry} /></label>
          <button type="button" className="brain-primary" onClick={() => { select(null); setEditing(emptyEntry); }}><Plus size={17} aria-hidden="true" /> New entry</button>
        </div>
      </header>
      {githubImport.message && (
        <p className={`brain-import-feedback${githubImport.error ? " brain-error" : ""}`} role={githubImport.error ? "alert" : "status"}>{githubImport.message}</p>
      )}
      <div className="brain-grid">
        <section className="brain-graph-column" aria-label="Graph view">
          <BrainMap key={example ? "example" : "library"} entries={mapEntries} selection={selection} matchingEntries={matches} example={example}
            onSelect={(node) => revealSelection(node.type === "tag" ? { tag: node.tag } : { entryId: node.entryId })} />
          <div className="brain-map-meta">
            <div className="brain-legend" aria-label="Graph legend">
              <span className="legend-note">Note</span><span className="legend-skill">Skill</span><span className="legend-tag">Tag</span>
            </div>
            <p id="brain-map-controls">Drag to pan · Scroll or pinch to zoom<span className="brain-keyboard-help"> · Arrow keys to pan, + or − to zoom, 0 to fit</span><span className="brain-visually-hidden">. On a node, use the arrow keys to move between nodes and Enter to open it.</span></p>
          </div>
        </section>
        <aside className="brain-inspector" aria-label="Second Brain library">
          {githubPanel}
          <section className="brain-library">
            <h2>Library</h2>
            <label className="brain-search"><Search size={17} aria-hidden="true" /><input aria-label="Search library" placeholder="Search notes and skills" type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
            {example && <p className="brain-example-copy">Add your first entry to replace the example with your own graph.</p>}
          </section>

          <div className="brain-detail" ref={detail}>
            <div className="brain-status" aria-live="polite">{error ? !editing && <p className="brain-error" role="alert">{error}</p> : message && <p>{message}</p>}</div>
            {editing ? <BrainEditor key={editing.id || editing.title || "new"} entry={editing} error={error} onSave={saveEntry} onCancel={() => { setEditing(null); setError(""); setMessage(""); }} onDelete={() => {
              try { onChange(items.filter((item) => item.id !== editing.id)); select(null); setMessage("Entry deleted."); }
              catch (failure) { setError(failure.message); }
            }} /> : entry || selection?.tag ? <section className="brain-selection">
              <div className="brain-heading"><h3>{entry?.title || selection.tag}</h3>
                <button type="button" className="brain-icon-button" aria-label="Close entry details" title="Close details" onClick={() => select(null)}><X size={17} /></button>
              </div>
              {entry ? <>
                <p className="brain-entry-label">{repoUrl ? "GitHub project" : formatKind(entry.kind)} · {example ? "Example" : entry.enabled ? "Available to Aurora’s AI" : "Saved for reference"}</p>
                <p className="brain-entry-body">{entry.body}</p>
                {displayTags.length > 0 && <div className="brain-topic-links">{[...new Set(displayTags)].map((tag) => <button type="button" key={tag} onClick={() => select({ tag: tag.trim().toLowerCase() })}>#{tag}</button>)}</div>}
                {!example && <div className="brain-actions brain-entry-actions">
                  {repoUrl && <a className="brain-repo-link" href={repoUrl} target="_blank" rel="noopener noreferrer">Open on GitHub <ExternalLink size={14} aria-hidden="true" /></a>}
                  {repoUrl && <button type="button" onClick={() => onSelectProject(entry)}>Open workspace</button>}
                  <button type="button" onClick={() => setEditing(entry)}>Edit</button>
                  {entry.kind === "skill" && <button type="button" onClick={() => {
                    const skill = buildSkillHandoff(entry);
                    downloadMarkdown(skill.filename, skill.markdown);
                    setError("");
                    setMessage(`Place SKILL.md in a folder named ${skill.directory} where your agent loads skills.`);
                  }}><Download size={16} /> Download SKILL.md</button>}
                </div>}
              </> : <>
                <p className="brain-entry-label">{related.length} linked {related.length === 1 ? "entry" : "entries"}</p>
                <EntryList entries={related} onSelect={(id) => select({ entryId: id })} />
              </>}
            </section> : null}
          </div>

          <section className="brain-library brain-results" aria-label={example ? "Example entries" : "Saved entries"}>
            <h3>{search ? `${entries.length} ${entries.length === 1 ? "result" : "results"}` : example ? "Example entries" : "Saved entries"}</h3>
            {entries.length ? <EntryList entries={entries} selected={selection?.entryId} onSelect={(id) => revealSelection({ entryId: id })} />
              : <p className="brain-example-copy">No entries match your search.</p>}
          </section>

          <details className="brain-handoff">
            <summary>Bring context to another AI</summary>
            <p>{items.length ? "Choose the entries to share." : "Save an entry to share it with another AI."}</p>
            {items.length > 0 && <>
              <div className="brain-handoff-list">{items.map((item) => <label key={item.id} className="brain-check"><input type="checkbox" checked={included.includes(item.id)}
                onChange={(event) => { setHandoffMessage(""); setIncluded(event.target.checked ? [...included, item.id] : included.filter((id) => id !== item.id)); }} /> <span>{item.title} · {formatKind(item.kind)}</span></label>)}</div>
              <div className="brain-actions">
                <button type="button" disabled={!handoff.length} onClick={copyHandoff}><Copy size={16} /> Copy context</button>
                <button type="button" disabled={!handoff.length} onClick={() => { downloadMarkdown("aurora-context.md", buildBrainHandoff(handoff)); setHandoffMessage("Context prepared as aurora-context.md."); }}><Download size={16} /> Download</button>
              </div>
              {handoffMessage && <p role="status">{handoffMessage}</p>}
            </>}
          </details>

          <details className="brain-model">
            <summary>Aurora’s AI model</summary>
            <div className="brain-actions"><label>Local Ollama model<select value={model} onChange={(event) => changeModel(event.target.value)}>
              <option value="">Automatic</option>
              {model && !models.includes(model) && <option value={model}>{model}</option>}
              {models.map((name) => <option key={name} value={name}>{name}</option>)}
            </select></label><button type="button" disabled={modelStatus === "Checking Ollama…"} onClick={refreshModels}>Find models</button></div>
            <p>{modelStatus || "Enabled entries follow you when you switch models in Aurora."}</p>
          </details>
        </aside>
      </div>
    </section>
  );
}
