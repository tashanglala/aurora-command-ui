import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import test from "node:test";
import { authorizeLocalPath, indexProject, isIndexablePath } from "./indexing.mjs";

async function testDirectories(t) {
  const base = await realpath(tmpdir());
  const sandbox = await mkdtemp(join(base, "aurora-index-test-"));
  t.after(async () => {
    const resolved = await realpath(sandbox);
    assert.equal(dirname(resolved), base);
    assert.match(basename(resolved), /^aurora-index-test-/);
    await rm(resolved, { recursive: true });
  });
  const allowed = join(sandbox, "project");
  const outside = join(sandbox, "project-sibling");
  await Promise.all([mkdir(allowed), mkdir(outside)]);
  return { allowed, outside };
}

async function writeSource(root, path, data) {
  const file = join(root, ...path.split("/"));
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, data);
}

test("indexes an authorized checkout and preserves line endings, notes and revisions", async (t) => {
  const { allowed, outside } = await testDirectories(t);
  await Promise.all([
    writeSource(allowed, "src/main.jsx", "import React from 'react';\r\nexport const message = 'Olá 🌱';\r\n"),
    writeSource(allowed, "src/login.js", "const password = 'fixture-redact-this';\r\nexport const login = () => {};\r\n"),
    writeSource(allowed, "README.md", "# Workspace fixture\n"),
    writeSource(allowed, "package.json", JSON.stringify({
      dependencies: { react: "^18.0.0" }, devDependencies: { vite: "^6.0.0" },
    })),
    writeSource(allowed, "backend/requirements.txt", "Flask==2.0.0\nuvicorn[standard]>=1\n"),
    writeSource(allowed, "backend/pyproject.toml", '[project]\n\nname = "test"\ndependencies = [\n  "Django>=5.0",\n  "fastapi[standard]",\n]\n\n[build-system]\n'),
    writeSource(allowed, "dist/output.js", "excluded build output"),
    writeSource(allowed, ".env", "excluded env"),
    writeSource(allowed, "secrets/details.js", "excluded directory"),
    writeSource(allowed, "src/key.js", "-----BEGIN PRIVATE KEY-----\nexcluded private key\n-----END PRIVATE KEY-----"),
    writeSource(allowed, "src/big.js", Buffer.alloc(65_540, 0x20)),
    writeSource(allowed, "src/binary.js", Buffer.from([65, 0, 65])),
    writeSource(outside, "outside.txt", "outside scope"),
  ]);
  const logs = [];
  const project = { localPath: allowed };
  const settings = { roots: [allowed], log: (line) => logs.push(line) };
  const first = await indexProject(project, settings);
  assert.equal(first.mode, "local");
  assert.match(first.revision, /^sha256:[a-f0-9]{64}$/);
  assert.ok(first.indexedAt > 0);
  assert.deepEqual(first.files.map(({ path }) => path).sort(), [
    "README.md", "backend/pyproject.toml", "backend/requirements.txt", "package.json", "src/login.js", "src/main.jsx",
  ]);
  const source = first.files.find(({ path }) => path === "src/main.jsx");
  assert.equal(source.text, "import React from 'react';\r\nexport const message = 'Olá 🌱';\r\n");
  assert.equal(source.redacted, false);
  const login = first.files.find(({ path }) => path === "src/login.js");
  assert.ok(login.redacted);
  assert.match(login.text, /\r\nexport const login/);
  assert.doesNotMatch(login.text, /fixture-redact-this/);
  assert.deepEqual(first.overview.languages, ["JavaScript"]);
  assert.deepEqual(first.overview.frameworks, ["Django", "FastAPI", "Flask", "React", "Vite"]);
  assert.ok(first.overview.dependencies.includes("uvicorn"));
  assert.ok(logs.some((line) => /Indexed 6/.test(line)));
  assert.equal((await indexProject(project, settings)).revision, first.revision);
  await writeSource(allowed, "README.md", "# Updated workspace fixture\n");
  assert.notEqual((await indexProject(project, settings)).revision, first.revision);
});

test("a link inside an authorized checkout cannot add files from outside it", async (t) => {
  const { allowed, outside } = await testDirectories(t);
  const link = join(allowed, "outside-link");
  await writeSource(outside, "outside.txt", "outside scope");
  try {
    await symlink(outside, link, process.platform === "win32" ? "junction" : "dir");
  } catch (error) {
    if (!["EACCES", "EPERM"].includes(error.code)) throw error;
    t.skip("This test environment cannot create symbolic links.");
    return;
  }
  await assert.rejects(authorizeLocalPath(link, [allowed]), /outside/);
  assert.deepEqual((await indexProject({ localPath: allowed }, { roots: [allowed] })).files, []);
});

test("local authorization rejects relative paths, disabled roots, siblings, and excluded subfolders", async (t) => {
  const { allowed, outside } = await testDirectories(t);
  await mkdir(join(allowed, ".git"));
  assert.equal(await authorizeLocalPath(allowed, [allowed]), await realpath(allowed));
  await assert.rejects(authorizeLocalPath("src", [allowed]), /absolute path/);
  await assert.rejects(authorizeLocalPath(allowed), /authorized local project root/);
  await assert.rejects(authorizeLocalPath(outside, [allowed]), /outside/);
  await assert.rejects(authorizeLocalPath(join(allowed, ".git"), [allowed]), /outside/);
  const cancellation = new AbortController();
  cancellation.abort();
  await assert.rejects(indexProject({ localPath: allowed }, { roots: [allowed], signal: cancellation.signal }), { name: "AbortError" });
  for (const path of ["src/a.jsx", "Dockerfile", "go.mod"]) assert.ok(isIndexablePath(path), path);
  for (const path of ["../secrets.js", "src//main.js", "a\\main.js", "test.constructor", "a.js:metadata", ".env.js", "node_modules/lib/index.js"]) {
    assert.ok(!isIndexablePath(path), path);
  }
});

test("GitHub indexing uses pinned public source and fixed origin GETs", async (t) => {
  const fullName = "workspace-fixture/demo";
  const api = `https://api.github.com/repos/${fullName}`;
  const commitId = "a".repeat(40);
  const treeId = "b".repeat(40);
  const raw = `https://raw.githubusercontent.com/${fullName}/${commitId}`;
  const responses = new Map([
    [api, () => Response.json({ private: false, default_branch: "feature/demo" })],
    [`${api}/commits/feature%2Fdemo`, () => Response.json({ sha: commitId, commit: { tree: { sha: treeId } } })],
    [`${api}/git/trees/${treeId}?recursive=1`, () => Response.json({ truncated: true, tree: [
      { path: "README.md", mode: "100644", size: 12, type: "blob" },
      { path: "src/main page.ts", mode: "100755", size: 14, type: "blob" },
      { path: "src/link.ts", mode: "120000", size: 14, type: "blob" },
      { path: ".env", mode: "100644", size: 14, type: "blob" },
      { path: "../malformed.js", mode: "100644", size: 14, type: "blob" },
      { path: "build/generated.js", mode: "100644", size: 14, type: "blob" },
    ] })],
    [`${raw}/README.md`, () => new Response("# GitHub test")],
    [`${raw}/src/main%20page.ts`, () => new Response("export const value = 3;")],
  ]);
  const mock = t.mock.method(globalThis, "fetch", async (url, request) => {
    assert.ok(responses.has(url), url);
    assert.equal(request.method, "GET");
    assert.equal(request.credentials, "omit");
    assert.equal(request.redirect, "error");
    assert.equal(new Headers(request.headers).has("authorization"), false);
    return responses.get(url)();
  });
  const snapshot = await indexProject({ fullName });
  assert.equal(mock.mock.callCount(), 5);
  assert.equal(snapshot.mode, "github");
  assert.equal(snapshot.revision, commitId);
  assert.equal(snapshot.defaultBranch, "feature/demo");
  assert.deepEqual(snapshot.files.map((file) => file.path), ["README.md", "src/main page.ts"]);
  assert.deepEqual(snapshot.overview.languages, ["TypeScript"]);
  assert.ok(snapshot.overview.notes.some((note) => /scan limit/.test(note)));
});

test("GitHub stops before fetching source for malformed and non-public repository requests", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ default_branch: "main", private: true }));
  await assert.rejects(indexProject({ fullName: "https://example.test/repo" }), /valid GitHub repository/);
  await assert.rejects(indexProject({ fullName: "test/.." }), /valid GitHub repository/);
  assert.equal(mock.mock.callCount(), 0);
  await assert.rejects(indexProject({ fullName: "workspace-fixture/demo" }), /public repositories/);
  assert.equal(mock.mock.callCount(), 1);
});
