const fs = require("node:fs");
const path = require("node:path");
const { Notification } = require("electron");

// Keeps task reminders alive in the Electron process even when the renderer is
// hidden or minimized. The renderer sends a sanitized task snapshot over IPC.
function createReminderService(userDataPath) {
  const statePath = path.join(userDataPath, "aurora-reminders.json");
  let state = { enabled: true, intervalMin: 30, tasks: [], lastNotifiedAt: 0 };
  let timer;

  try {
    const saved = JSON.parse(fs.readFileSync(statePath, "utf8"));
    if (saved && typeof saved === "object") state = { ...state, ...saved };
  } catch { /* first run */ }

  const persist = () => {
    try { fs.writeFileSync(statePath, JSON.stringify(state, null, 2), "utf8"); } catch { /* best effort */ }
  };
  const cleanTasks = (tasks) => Array.isArray(tasks) ? tasks.slice(0, 500).map((task) => ({
    id: String(task?.id ?? ""), title: String(task?.title ?? "").slice(0, 180),
    due: typeof task?.due === "string" ? task.due.slice(0, 10) : "", done: Boolean(task?.done),
  })).filter((task) => task.title) : [];
  const notify = () => {
    if (!state.enabled || !state.tasks.length || !Notification.isSupported()) return;
    const open = state.tasks.filter((task) => !task.done);
    if (!open.length) return;
    const today = new Date().toISOString().slice(0, 10);
    const late = open.filter((task) => task.due && task.due < today).length;
    const body = `You have ${open.length} unfinished task${open.length === 1 ? "" : "s"}${late ? `, ${late} overdue` : ""}. Next: ${open.slice(0, 3).map((task) => task.title).join(", ")}.`;
    new Notification({ title: "AURORA · Background reminder", body, silent: false }).show();
    state.lastNotifiedAt = Date.now();
    persist();
  };
  const schedule = () => {
    clearInterval(timer);
    timer = undefined;
    const minutes = Number(state.intervalMin);
    if (!state.enabled || !minutes) return;
    timer = setInterval(notify, Math.max(1, minutes) * 60000);
  };
  const sync = (payload = {}) => {
    state = { ...state, enabled: payload.enabled !== false, intervalMin: Number(payload.intervalMin) || 0, tasks: cleanTasks(payload.tasks) };
    persist();
    schedule();
  };
  const stop = () => { clearInterval(timer); timer = undefined; };
  return { sync, stop };
}

module.exports = { createReminderService };
