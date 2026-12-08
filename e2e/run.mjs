// Runs the Playwright tests against a throwaway stack: a Postgres container
// (or E2E_DATABASE_URL, as in CI), `prisma migrate deploy`, and the Express
// server serving the built SPA from dist/. Everything is torn down afterwards.
// Extra arguments go to `playwright test`.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const server = path.join(root, "server");
const PORT = process.env.E2E_PORT ?? "3097";
const CONTAINER = "fl-e2e-pg";
const PG_PORT = "55433";

const sh = (cmd, args, opts = {}) => spawnSync(cmd, args, { stdio: "inherit", ...opts });
const quiet = (cmd, args) => spawnSync(cmd, args, { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(what, check, seconds = 60) {
  for (let i = 0; i < seconds * 2; i++) {
    if (await check()) return;
    await sleep(500);
  }
  throw new Error(`timed out waiting for ${what}`);
}

if (!existsSync(path.join(root, "dist", "index.html"))) {
  console.error("dist/ is missing: run `npm run build` first.");
  process.exit(1);
}

let ownsDatabase = false;
let app;
let code = 1;
try {
  let databaseUrl = process.env.E2E_DATABASE_URL;
  if (!databaseUrl) {
    quiet("docker", ["rm", "-f", CONTAINER]); // only ever this script's own container
    const run = sh("docker", [
      "run", "-d", "--rm", "--name", CONTAINER,
      "-e", "POSTGRES_USER=fitness", "-e", "POSTGRES_PASSWORD=password", "-e", "POSTGRES_DB=fitness",
      "-p", `127.0.0.1:${PG_PORT}:5432`, "postgres:15",
    ], { stdio: ["ignore", "ignore", "inherit"] });
    if (run.status !== 0) throw new Error("could not start the test database");
    ownsDatabase = true;
    databaseUrl = `postgresql://fitness:password@127.0.0.1:${PG_PORT}/fitness`;
    // pg_isready passes once during first-boot init before the real server is up.
    await waitFor("postgres", () =>
      spawnSync("docker", ["exec", CONTAINER, "psql", "-U", "fitness", "-d", "fitness", "-h", "127.0.0.1", "-c", "select 1"], { stdio: "ignore" }).status === 0
    );
  }

  const env = { ...process.env, DATABASE_URL: databaseUrl, JWT_SECRET: "e2e-test-secret", PORT, NODE_ENV: "test" };
  if (sh("npx", ["prisma", "migrate", "deploy"], { cwd: server, env, stdio: ["ignore", "ignore", "inherit"] }).status !== 0) {
    throw new Error("prisma migrate deploy failed");
  }

  app = spawn("node", ["src/index.js"], { cwd: server, env, stdio: ["ignore", "ignore", "inherit"] });
  await waitFor("the server", async () => {
    try {
      return (await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok;
    } catch {
      return false;
    }
  });

  code = sh("npx", ["playwright", "test", ...process.argv.slice(2)], { cwd: root, env: { ...process.env, E2E_PORT: PORT } }).status ?? 1;
} catch (err) {
  console.error(String(err.message ?? err));
} finally {
  app?.kill();
  if (ownsDatabase) quiet("docker", ["stop", CONTAINER]);
}
process.exit(code);
