import { normalizeTags, TITLE_LIMIT } from "./brain.js";
import { repositoryUrl } from "./github.js";

function sourceUrl(source) {
  if (source?.type !== "github" || typeof source.repositoryId !== "string" || !/^[1-9]\d*$/.test(source.repositoryId) ||
      typeof source.fullName !== "string") return "";
  const canonical = repositoryUrl(source.fullName);
  return canonical === source.url ? canonical : "";
}

export function githubProjectUrl(item) {
  return sourceUrl(item?.source);
}

function projectNote(repo, source, id) {
  const description = typeof repo.description === "string" ? repo.description.trim().slice(0, 4000) : "";
  const language = typeof repo.language === "string" ? repo.language.trim() : "";
  const topics = Array.isArray(repo.topics) ? repo.topics.filter((topic) => typeof topic === "string") : [];
  const pushed = Date.parse(repo.lastPush);
  const statuses = [repo.fork && "Fork", repo.archived && "Archived", repo.disabled && "Disabled"].filter(Boolean);
  const metadata = [
    `GitHub repository · ${source.url}`,
    language && `Primary language · ${language}`,
    Number.isFinite(pushed) && `Last push · ${new Date(pushed).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}`,
    statuses.join(" · "),
  ].filter(Boolean).join("\n");

  return {
    id,
    kind: "note",
    title: source.fullName.split("/")[1].slice(0, TITLE_LIMIT),
    body: [description, metadata].filter(Boolean).join("\n\n"),
    tags: normalizeTags(["github", "project", language, ...topics].join(",")),
    enabled: false,
    source,
  };
}

export function importGithubProjects(items, repos) {
  const knownRepos = new Set(items.filter(githubProjectUrl).map((item) => item.source.repositoryId));
  const knownIds = new Set(items.map((item) => item.id));
  const newNotes = [];
  let skipped = 0;

  for (const repo of repos) {
    const source = { type: "github", repositoryId: repo?.repositoryId, fullName: repo?.fullName, url: repo?.url };
    if (!sourceUrl(source)) continue;
    const id = `github:${source.repositoryId}`;
    if (knownRepos.has(source.repositoryId) || knownIds.has(id)) {
      skipped += 1;
      continue;
    }
    newNotes.push(projectNote(repo, source, id));
    knownRepos.add(source.repositoryId);
    knownIds.add(id);
  }

  return { items: newNotes.length ? [...newNotes, ...items] : items, added: newNotes.length, skipped };
}
