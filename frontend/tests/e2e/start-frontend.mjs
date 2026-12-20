import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const next = resolve(root, "node_modules/next/dist/bin/next");
const marker = resolve(root, ".next-e2e/source-fingerprint.txt");
function fingerprint() {
  const hash = createHash("sha256");
  function add(path) {
    if (!existsSync(path)) return;
    const entries = readdirSync(path, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const full = resolve(path, entry.name);
      if (entry.isDirectory()) add(full);
      else { hash.update(full); hash.update(readFileSync(full)); }
    }
  }
  add(resolve(root, "app")); add(resolve(root, "public"));
  for (const name of ["next.config.ts", "tsconfig.json", "package-lock.json", "postcss.config.mjs", ".env", ".env.local", ".env.production", ".env.production.local"]) {
    const file = resolve(root, name);
    if (existsSync(file)) hash.update(readFileSync(file));
  }
  hash.update(process.env.NEXT_PUBLIC_API_BASE_URL || "");
  hash.update(process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY || "");
  hash.update(process.env.NEXT_PUBLIC_MIDTRANS_IS_PRODUCTION || "");
  return hash.digest("hex");
}
if (!existsSync(marker) || !existsSync(resolve(root, ".next-e2e/BUILD_ID")) || readFileSync(marker, "utf8") !== fingerprint()) {
  const build = spawnSync(process.execPath, [next, "build"], { cwd: root, env: process.env, stdio: "inherit" });
  if (build.status !== 0) process.exit(build.status || 1);
  writeFileSync(marker, fingerprint());
}
const server = spawn(process.execPath, [next, "start", "--hostname", "127.0.0.1", "--port", "3100"], { cwd: root, env: process.env, stdio: "inherit" });
server.on("exit", (code) => process.exit(code || 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.kill());
