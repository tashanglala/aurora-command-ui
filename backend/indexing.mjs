import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, opendir, realpath, stat } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";

const API = "https://api.github.com";
const RAW = "https://raw.githubusercontent.com";
const MAX_FILES = 80;
const MAX_FILE_BYTES = 64 * 1024;
const MAX_SOURCE_BYTES = 1536 * 1024;
const MAX_TREE_BYTES = 8 * 1024 * 1024;
const MAX_SCAN_ENTRIES = 20_000;
const MAX_DEPTH = 16;
const READ_CONCURRENCY = 5;
const SHA = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i;
const REPOSITORY = /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9._-]{1,100}$/i;
const DECODER = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

const excludedDirectories = new Set([
  "node_modules", "vendor", "bower_components", "dist", "build", "out", "coverage", "target",
  "bin", "obj", "bundles", "cache", "caches", "venv", "env", "__pycache__", "fixtures-private",
  "secrets", "credentials", "certs", "certificates", "private", "mediapipe",
]);

const buildFiles = new Set([
  "dockerfile", "containerfile", "makefile", "cmakelists.txt", "gemfile", "rakefile", "procfile",
]);
const manifestFiles = new Set([
  "package.json", "pyproject.toml", "requirements.txt", "requirements.in", "setup.py", "setup.cfg",
  "cargo.toml", "go.mod", "pom.xml", "build.gradle", "build.gradle.kts", "composer.json",
  "docker-compose.yml", "docker-compose.yaml", "compose.yml", "compose.yaml", "deno.json",
  "tsconfig.json", "pubspec.yaml",
]);
const excludedFiles = new Set([
  "package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "poetry.lock",
  "composer.lock", "uv.lock", "cargo.lock", "go.sum",
]);

const languageByExtension = {
  js: "JavaScript", jsx: "JavaScript", mjs: "JavaScript", cjs: "JavaScript",
  ts: "TypeScript", tsx: "TypeScript", mts: "TypeScript", cts: "TypeScript",
  py: "Python", pyi: "Python", rb: "Ruby", go: "Go", rs: "Rust", php: "PHP",
  java: "Java", kt: "Kotlin", kts: "Kotlin", cs: "C#", dart: "Dart", swift: "Swift",
  c: "C", h: "C/C++", cc: "C++", cpp: "C++", hpp: "C++", scala: "Scala", ex: "Elixir",
  exs: "Elixir", lua: "Lua", r: "R", tf: "Terraform", sql: "SQL", graphql: "GraphQL",
  gql: "GraphQL", vue: "Vue", svelte: "Svelte", astro: "Astro", css: "CSS", scss: "SCSS",
  sass: "Sass", less: "Less", html: "HTML", htm: "HTML", md: "Markdown", mdx: "Markdown",
  rst: "reStructuredText", txt: "Text", adoc: "AsciiDoc", json: "JSON", jsonc: "JSON",
  yaml: "YAML", yml: "YAML", toml: "TOML", ini: "INI", cfg: "Configuration",
  xml: "XML", gradle: "Gradle", csproj: "MSBuild", fsproj: "MSBuild",
  sh: "Shell", bash: "Shell", zsh: "Shell", ps1: "PowerShell", bat: "Batch", cmd: "Batch",
};
const markupLanguages = new Set([
  "JSON", "YAML", "TOML", "INI", "XML", "Text", "Configuration", "Markdown", "reStructuredText",
  "AsciiDoc", "Gradle", "MSBuild",
]);

const frameworkPackages = {
  react: "React", next: "Next.js", vue: "Vue", nuxt: "Nuxt", "@angular/core": "Angular",
  svelte: "Svelte", "@sveltejs/kit": "SvelteKit", astro: "Astro", vite: "Vite", express: "Express",
  fastify: "Fastify", "@nestjs/core": "NestJS", hono: "Hono", electron: "Electron", flask: "Flask",
  django: "Django", fastapi: "FastAPI", "@remix-run/react": "Remix", tailwindcss: "Tailwind CSS",
  vitest: "Vitest", jest: "Jest", "@playwright/test": "Playwright",
};

const secretFileName = /(?:^|[._-])(?:dotenv|secret[s]?|credential[s]?|auth-token|token[s]?|password[s]?|private-key|keystore|identity|service-account)(?:[._-]|$)|(?:^|\.)local\.|^id_(?:rsa|ed25519|ecdsa|dsa)$|\.(?:pem|p12|pfx|key|crt|cer|jks|kdbx|sqlite3?)$/i;
const privateKey = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/i;
const secretLine = /\b(?:(?:[a-z0-9]+[_-])*(?:api[_-]?key|(?:access[_-]?)?token|(?:client|session)[_-]?secret|secret[_-]?key|password|passwd|private[_-]?key|authorization|credential))["']?\s*[:=]\s*["'][^"'\r\n]{6,}["']|\b(?:github_pat_|gh[pousr]_|sk-(?:proj-)?|glpat-|xox[baprs]-|npm_|AIza)[a-z0-9_-]{20,}|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\bBearer\s+[a-z0-9._~-]{24,}|:\/\/[^\s/@:]+:[^\s/@]+@/i;

function allowedSegment(name) {
  return typeof name === "string" && name.length <= 255 && Boolean(name) &&
    !name.startsWith(".") && !/[\\/:\u0000-\u001f\u007f]/.test(name) &&
    !/[. ]$/.test(name) && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) &&
    !excludedDirectories.has(name.toLowerCase()) && !secretFileName.test(name);
}

function languageOf(path) {
  const name = path.toLowerCase().split("/").at(-1);
  if (buildFiles.has(name)) return "Build configuration";
  if (name === "go.mod") return "Go";
  const extension = name.includes(".") ? name.split(".").at(-1) : "";
  return Object.hasOwn(languageByExtension, extension) ? languageByExtension[extension] : undefined;
}

export function isIndexablePath(path) {
  if (typeof path !== "string" || path.length > 512 || !languageOf(path)) return false;
  const parts = path.split("/");
  const name = parts.at(-1).toLowerCase();
  return parts.length <= MAX_DEPTH + 1 && parts.every(allowedSegment) && !excludedFiles.has(name) &&
    !/\.(?:min|bundle|generated)\.[a-z0-9]+$/.test(name);
}

function pathPriority(path) {
  const parts = path.toLowerCase().split("/");
  const name = parts.at(-1);
  const depth = parts.length - 1;
  if (manifestFiles.has(name) || buildFiles.has(name)) return Math.min(depth, 5);
  if (/^(?:readme|architecture|contributing)(?:\.|$)/.test(name)) return 8 + Math.min(depth, 8);
  if (/^(?:main|index|app|server|settings|routes|manage)\./.test(name)) return 12 + Math.min(depth, 8);
  if (/^(?:docs|doc|test|tests|spec|__tests__)$/.test(parts[0])) return 24 + Math.min(depth, 10);
  if (!depth) return 22;
  if (/^(?:src|app|lib|backend|server|api|electron|pages|packages|internal|cmd)$/.test(parts[0])) {
    return 27 + Math.min(depth, 10);
  }
  return 42 + Math.min(depth, 10);
}

function cleanText(bytes) {
  if (!bytes.length || bytes.includes(0)) return null;
  let text;
  try {
    text = DECODER.decode(bytes);
  } catch {
    return null;
  }
  if (/[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/.test(text) || privateKey.test(text)) return null;
  let redacted = false;
  const clean = text.replace(/[^\r\n]+/g, (line) => {
    if (!secretLine.test(line)) return line;
    redacted = true;
    return "[Removed a credential-like value]";
  });
  return { text: clean, redacted };
}

async function readResponse(response, maximum) {
  if (!response.body) return null;
  const advertisedLength = Number(response.headers.get("content-length"));
  if (advertisedLength > maximum) {
    await response.body.cancel();
    return null;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let count = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, count);
      count += value.byteLength;
      if (count > maximum) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

async function githubGet(url, signal, accept, maximum) {
  const timeout = AbortSignal.timeout(18_000);
  let response;
  try {
    response = await fetch(url, {
      method: "GET",
      redirect: "error",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { Accept: accept, "User-Agent": "Aurora-Workspace" },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    signal?.throwIfAborted();
    throw new Error("Aurora could not reach GitHub. Check the connection or use a local checkout.", { cause: error });
  }
  if (response.status === 404) {
    await response.body?.cancel();
    throw Object.assign(new Error("GitHub could not find this public repository or source file."), { status: 404 });
  }
  if (!response.ok) {
    await response.body?.cancel();
    const message = (response.status === 403 || response.status === 429)
      ? "GitHub refused the request or reached its public rate limit. Retry later or use a local checkout."
      : `GitHub returned HTTP ${response.status} while reading the project.`;
    throw new Error(message);
  }
  return readResponse(response, maximum);
}

async function githubJson(url, signal, maximum = 1024 * 1024) {
  const bytes = await githubGet(url, signal, "application/vnd.github+json", maximum);
  if (!bytes) throw new Error("GitHub returned project metadata beyond Aurora's read limit.");
  try {
    return JSON.parse(bytes.toString("utf8"));
  } catch {
    throw new Error("GitHub returned unreadable project metadata.");
  }
}

async function readGithubRepository(fullName, { signal, log }) {
  if (typeof fullName !== "string" || !REPOSITORY.test(fullName) || /\/(?:\.|\.\.)$/.test(fullName)) {
    throw new Error("Choose a valid GitHub repository or an authorized local checkout.");
  }
  const base = `${API}/repos/${fullName}`;
  const metadata = await githubJson(base, signal);
  const branch = metadata?.default_branch;
  if (metadata?.private !== false || (metadata.visibility && metadata.visibility !== "public")) {
    throw new Error("GitHub indexing is available for public repositories. Use an authorized local checkout for this project.");
  }
  if (typeof branch !== "string" || !branch || branch.length > 255 || branch === "." || branch === "..") {
    throw new Error("GitHub did not report a default branch for this repository.");
  }

  const commit = await githubJson(`${base}/commits/${encodeURIComponent(branch)}`, signal);
  const revision = commit?.sha;
  const treeId = commit?.commit?.tree?.sha;
  if (typeof revision !== "string" || typeof treeId !== "string" || !SHA.test(revision) || !SHA.test(treeId)) {
    throw new Error("GitHub did not return a valid repository revision.");
  }
  log(`Reading public source at ${revision.slice(0, 12)}.`);
  const tree = await githubJson(`${base}/git/trees/${treeId}?recursive=1`, signal, MAX_TREE_BYTES);
  if (!Array.isArray(tree?.tree)) throw new Error("GitHub did not return a readable source tree.");
  const paths = tree.tree
    .filter((entry) => entry?.type === "blob" && /^(?:100644|100755)$/.test(entry.mode) &&
      (!Number.isSafeInteger(entry.size) || (entry.size > 0 && entry.size <= MAX_FILE_BYTES)) && isIndexablePath(entry.path))
    .map((entry) => entry.path);
  const read = (path) => githubGet(
    `${RAW}/${fullName}/${revision}/${path.split("/").map(encodeURIComponent).join("/")}`,
    signal, "application/octet-stream", MAX_FILE_BYTES,
  );
  return { paths, read, revision, defaultBranch: branch, scanLimited: tree.truncated === true, mode: "github" };
}

function isLocalAbsolute(path) {
  return typeof path === "string" && isAbsolute(path) &&
    (process.platform !== "win32" || /^[a-z]:[\\/]/i.test(path));
}

function isInside(root, location) {
  const rest = relative(root, location);
  return rest === "" || (rest !== ".." && !rest.startsWith(`..${sep}`) && !isAbsolute(rest));
}

export async function authorizeLocalPath(path, roots) {
  if (!isLocalAbsolute(path)) throw new Error("Enter an absolute path for the local checkout.");
  if (!Array.isArray(roots) || !roots.some(isLocalAbsolute)) {
    throw new Error("Configure an authorized local project root on the Aurora worker first.");
  }
  const configuredRoots = (await Promise.all(roots.filter(isLocalAbsolute).map(async (root) => {
    try { return await realpath(root); } catch { return null; }
  }))).filter(Boolean);
  let candidate;
  try {
    candidate = await realpath(path);
  } catch {
    throw new Error("The authorized local checkout could not be opened.");
  }
  if (!configuredRoots.some((root) => {
    if (!isInside(root, candidate)) return false;
    const rest = relative(root, candidate);
    return !rest || rest.split(sep).every(allowedSegment);
  })) {
    throw new Error("The selected checkout is outside Aurora's authorized project roots.");
  }
  if (!(await stat(candidate)).isDirectory()) throw new Error("The selected local checkout is not a directory.");
  return candidate;
}

async function walkProject(root, signal) {
  const pending = [[]];
  const paths = [];
  let entries = 0;
  while (pending.length && entries < MAX_SCAN_ENTRIES) {
    signal?.throwIfAborted();
    const parent = pending.pop();
    const directoryPath = join(root, ...parent);
    let dir;
    try {
      const directory = await realpath(directoryPath);
      if (directory !== directoryPath || !isInside(root, directory)) continue;
      dir = await opendir(directory);
    } catch (error) {
      if (parent.length && isUnavailableFile(error)) continue;
      throw error;
    }
    for await (const entry of dir) {
      signal?.throwIfAborted();
      entries += 1;
      if (entries >= MAX_SCAN_ENTRIES) break;
      if (!allowedSegment(entry.name) || entry.isSymbolicLink()) continue;
      const parts = [...parent, entry.name];
      if (entry.isDirectory() && parts.length <= MAX_DEPTH) pending.push(parts);
      if (entry.isFile() && isIndexablePath(parts.join("/"))) paths.push(parts.join("/"));
    }
  }
  return { paths, scanLimited: entries >= MAX_SCAN_ENTRIES };
}

async function readLocalFile(root, path, signal) {
  signal?.throwIfAborted();
  const candidate = join(root, ...path.split("/"));
  const resolved = await realpath(candidate);
  if (resolved !== candidate || !isInside(root, resolved)) return null;
  const expected = await lstat(resolved);
  if (!expected.isFile() || expected.nlink > 1 || !expected.size || expected.size > MAX_FILE_BYTES) return null;
  const flags = constants.O_RDONLY | (process.platform === "win32" ? 0 : (
    (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)
  ));
  const file = await open(resolved, flags);
  try {
    if (await realpath(candidate) !== resolved) return null;
    const [info, resolvedInfo] = await Promise.all([file.stat(), stat(resolved)]);
    if (!info.isFile() || info.ino !== expected.ino || info.dev !== expected.dev ||
        info.ino !== resolvedInfo.ino || info.dev !== resolvedInfo.dev ||
        info.nlink > 1 || !info.size || info.size > MAX_FILE_BYTES) return null;
    const bytes = Buffer.allocUnsafe(MAX_FILE_BYTES + 1);
    let count = 0;
    while (count < bytes.length) {
      signal?.throwIfAborted();
      const { bytesRead } = await file.read(bytes, count, bytes.length - count, count);
      if (!bytesRead) break;
      count += bytesRead;
    }
    return count <= MAX_FILE_BYTES ? bytes.subarray(0, count) : null;
  } finally {
    await file.close();
  }
}

async function readLocalRepository(localPath, { signal, log, roots }) {
  const root = await authorizeLocalPath(localPath, roots);
  log("Reading files in the authorized local checkout.");
  const scan = await walkProject(root, signal);
  return { ...scan, read: (path) => readLocalFile(root, path, signal), mode: "local" };
}

function isUnavailableFile(error) {
  return error.status === 404 || ["ENOENT", "EACCES", "EPERM", "ELOOP"].includes(error.code);
}

async function collectFiles(paths, read, signal) {
  const candidates = [...new Set(paths)].sort((left, right) =>
    pathPriority(left) - pathPriority(right) || left.localeCompare(right, "en"));
  const files = [];
  const maxAttempts = Math.min(candidates.length, MAX_FILES * 3);
  let totalBytes = 0;
  let filtered = 0;
  let limited = candidates.length > maxAttempts;
  for (let cursor = 0; cursor < maxAttempts; cursor += READ_CONCURRENCY) {
    signal?.throwIfAborted();
    if (files.length >= MAX_FILES || totalBytes >= MAX_SOURCE_BYTES) {
      limited = true;
      break;
    }
    const batch = candidates.slice(cursor, Math.min(maxAttempts, cursor + READ_CONCURRENCY));
    const reads = await Promise.all(batch.map(async (path) => {
      try { return await read(path); }
      catch (error) {
        signal?.throwIfAborted();
        if (isUnavailableFile(error)) return null;
        throw error;
      }
    }));
    signal?.throwIfAborted();
    for (const [index, bytes] of reads.entries()) {
      const clean = bytes ? cleanText(bytes) : null;
      if (!clean) {
        filtered += 1;
        continue;
      }
      if (files.length >= MAX_FILES || totalBytes + bytes.length > MAX_SOURCE_BYTES) {
        limited = true;
        continue;
      }
      totalBytes += bytes.length;
      const path = batch[index];
      files.push({ path, language: languageOf(path), ...clean });
    }
  }
  return { files, totalBytes, filtered, limited };
}

function dependencyNames(files) {
  const found = new Set();
  const add = (name) => {
    if (typeof name === "string" && /^[a-z0-9@][a-z0-9._/@-]{0,149}$/i.test(name)) found.add(name);
  };
  for (const file of files) {
    const name = file.path.split("/").at(-1).toLowerCase();
    if (name === "package.json") {
      let manifest;
      try { manifest = JSON.parse(file.text.replace(/^\uFEFF/, "")); } catch { continue; }
      for (const field of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
        const dependencies = manifest?.[field];
        if (dependencies && typeof dependencies === "object" && !Array.isArray(dependencies)) {
          Object.keys(dependencies).forEach(add);
        }
      }
    }
    if (/^requirements\.(?:txt|in)$/.test(name)) {
      for (const line of file.text.split(/\r?\n/)) {
        const match = line.trim().match(/^([a-z0-9][a-z0-9._-]*)(?:\s*[=<>!~;\[#]|\s*$)/i);
        if (match) add(match[1]);
      }
    }
    if (name === "pyproject.toml") {
      const project = file.text.match(/^\s*\[project\][\t ]*\r?\n([\s\S]*?)(?=^\[|(?![\s\S]))/m)?.[1];
      const array = project?.match(/^\s*dependencies\s*=\s*\[([\s\S]*?)^\s*\]|^\s*dependencies\s*=\s*\[([^\r\n]*)\]/m);
      for (const match of (array?.[1] || array?.[2] || "").matchAll(/["']([a-z0-9][a-z0-9._-]*)(?=[=<>!~;\[\s"'])/gi)) add(match[1]);
      const poetry = file.text.match(/^\s*\[tool\.poetry\.dependencies\][\t ]*\r?\n([\s\S]*?)(?=^\[|(?![\s\S]))/m)?.[1] || "";
      for (const match of poetry.matchAll(/^\s*([a-z0-9][a-z0-9._-]*)\s*=/gim)) {
        if (match[1].toLowerCase() !== "python") add(match[1]);
      }
    }
  }
  return [...found].sort((a, b) => a.localeCompare(b, "en"));
}

function describeSource(files, details) {
  const languages = new Map();
  for (const { language } of files) {
    if (!markupLanguages.has(language)) languages.set(language, (languages.get(language) || 0) + 1);
  }
  const dependencies = dependencyNames(files);
  const frameworks = new Set(dependencies.map((name) => {
    const key = name.toLowerCase();
    return Object.hasOwn(frameworkPackages, key) ? frameworkPackages[key] : "";
  }).filter(Boolean));
  const directories = [...new Set(files.map(({ path }) => path.includes("/") ? path.split("/")[0] : "").filter(Boolean))].slice(0, 12);
  const notes = [
    directories.length ? `Indexed folders include ${directories.join(", ")}.` : "",
    details.scanLimited ? "The original file listing was larger than Aurora's scan limit." : "",
    details.limited ? "Aurora indexed a bounded selection of source and documentation, prioritized by project structure." : "",
    details.filtered || files.some((file) => file.redacted)
      ? "Aurora skipped unreadable or unsuitable files and removed detected credential-like values from indexed text." : "",
    !files.length ? "Aurora found no eligible text files in this source." : "",
  ].filter(Boolean);
  return {
    languages: [...languages].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], "en")).map(([name]) => name),
    frameworks: [...frameworks].sort(),
    dependencies: dependencies.slice(0, 100),
    notes,
  };
}

function localRevision(files) {
  const hash = createHash("sha256");
  for (const { path, text } of files) hash.update(JSON.stringify([path, text]));
  return `sha256:${hash.digest("hex")}`;
}

export async function indexProject(project, { signal, log = () => {}, roots = [] } = {}) {
  signal?.throwIfAborted();
  const source = project?.localPath
    ? await readLocalRepository(project.localPath, { signal, log, roots })
    : await readGithubRepository(project?.fullName, { signal, log });
  const { files, totalBytes, limited, filtered } = await collectFiles(source.paths, source.read, signal);
  const overview = describeSource(files, { scanLimited: source.scanLimited, limited, filtered });
  log(`Indexed ${files.length} source and documentation file${files.length === 1 ? "" : "s"}.`);
  return {
    indexedAt: Date.now(),
    revision: source.revision || localRevision(files),
    mode: source.mode,
    defaultBranch: source.defaultBranch,
    files,
    totalBytes,
    overview,
  };
}
