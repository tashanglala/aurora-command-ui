import { DatabaseSync } from "node:sqlite";

export function openWorkspaceStore(filename) {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      payload TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id),
      status TEXT NOT NULL,
      scheduled_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      payload TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS jobs_queue ON jobs(status, scheduled_at, created_at);
    CREATE INDEX IF NOT EXISTS jobs_project ON jobs(project_id, created_at);
  `);
  const getProject = db.prepare("SELECT payload FROM projects WHERE id = ?");
  const projectGraph = db.prepare(`SELECT id, json_extract(payload, '$.fullName') AS fullName,
    json_extract(payload, '$.snapshot.overview') AS overview, json_extract(payload, '$.agentRoles') AS agentRoles FROM projects`);
  const setProject = db.prepare(`INSERT INTO projects (id, payload) VALUES (?, ?)
    ON CONFLICT(id) DO UPDATE SET payload = excluded.payload`);
  const getJob = db.prepare("SELECT payload FROM jobs WHERE id = ?");
  const setJob = db.prepare(`INSERT INTO jobs (id, project_id, status, scheduled_at, created_at, payload)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET
    status = excluded.status, scheduled_at = excluded.scheduled_at, payload = excluded.payload`);
  const projectJobs = db.prepare("SELECT payload FROM jobs WHERE project_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 100");
  const nextJob = db.prepare("SELECT payload FROM jobs WHERE status = 'queued' AND scheduled_at <= ? ORDER BY scheduled_at, created_at, rowid LIMIT 1");
  const runningJobs = db.prepare("SELECT payload FROM jobs WHERE status = 'running'");
  const getPayload = (row) => row ? JSON.parse(row.payload) : null;

  return {
    getProject: (id) => getPayload(getProject.get(id)),
    projectGraph: () => projectGraph.all().map(({ id, fullName, overview, agentRoles }) => ({
      id, fullName, overview: overview ? JSON.parse(overview) : null, agentRoles: agentRoles ? JSON.parse(agentRoles) : [],
    })),
    saveProject: (project) => setProject.run(project.id, JSON.stringify(project)),
    getJob: (id) => getPayload(getJob.get(id)),
    saveJob: (job) => setJob.run(job.id, job.projectId, job.status, job.scheduledAt, job.createdAt, JSON.stringify(job)),
    listJobs: (projectId) => projectJobs.all(projectId).map(getPayload),
    running: () => runningJobs.all().map(getPayload),
    next: (now) => getPayload(nextJob.get(now)),
    transaction(callback) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = callback();
        db.exec("COMMIT");
        return result;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    close: () => db.close(),
  };
}
