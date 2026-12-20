import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, openSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const backend = fileURLToPath(new URL("../../../backend/", import.meta.url));
const runDir = resolve(backend, "storage/framework/testing", `browser-e2e-${Date.now()}`);
mkdirSync(runDir, { recursive: true });
const env = {
  ...process.env,
  APP_ENV: "testing",
  APP_DEBUG: "false",
  APP_URL: "http://127.0.0.1:8010",
  APP_CONFIG_CACHE: resolve(runDir, "unused-config-cache.php"),
  E2E_RUN_DIR: runDir,
  DB_CONNECTION: "sqlite",
  DB_DATABASE: resolve(runDir, "database.sqlite"),
  DB_URL: "",
  CACHE_STORE: "array",
  SESSION_DRIVER: "array",
  FONNTE_TOKEN: "",
  MIDTRANS_IS_PRODUCTION: "false",
  MIDTRANS_NOTIFICATION_URL: "",
};
const prepared = spawnSync("php", ["tests/E2E/prepare.php"], { cwd: backend, env, stdio: "inherit" });
if (prepared.status !== 0) process.exit(prepared.status || 1);
const server = spawn("php", ["-S", "127.0.0.1:8010", "-t", "public", "tests/E2E/router.php"], { cwd: backend, env, stdio: ["ignore", "inherit", openSync(resolve(runDir, "server.log"), "a")] });
server.on("exit", (code) => process.exit(code || 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.kill());
