import { defineConfig } from "vite";

const remote = process.env.AURORA_WORKSPACE_REMOTE_URL;
const token = process.env.AURORA_WORKSPACE_REMOTE_TOKEN || "";
const localPort = Number(process.env.AURORA_WORKSPACE_PORT || 4318);
if (!Number.isInteger(localPort) || localPort < 1 || localPort > 65535) throw new Error("Invalid AURORA_WORKSPACE_PORT.");
let target = `http://127.0.0.1:${localPort}`;
if (remote) {
  const url = new URL(remote);
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash ||
      !/^[a-zA-Z0-9_-]{32,}$/.test(token)) {
    throw new Error("Configure a trusted HTTPS Aurora workspace origin and AURORA_WORKSPACE_REMOTE_TOKEN.");
  }
  target = url.origin;
}

const proxy = { "^/api/workspace/": {
  target, changeOrigin: true, secure: true,
  headers: remote ? { Authorization: `Bearer ${token}` } : undefined,
} };

export default defineConfig({
  base: "./",
  define: { __AURORA_REMOTE_WORKSPACE__: JSON.stringify(Boolean(remote)) },
  server: {
    proxy,
    watch: { ignored: ["**/.aurora-workspace/**", "**/backend/**", "**/dist/**"] },
  },
  preview: { proxy },
});
