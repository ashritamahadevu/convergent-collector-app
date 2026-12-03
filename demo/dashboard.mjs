// Paced walkthrough of the DrawBridge desktop dashboard, for screen recording.
//
//   npm run demo:dashboard            # uses demo/config.cjs
//   npm run demo:dashboard -- --build # force-rebuild the desktop app first
//
// It starts an isolated demo backend (its own temp data dir + random port, so
// your real ~/.drawbridge is never touched), loads a demo scenario, then walks
// Home -> History -> Growth -> Map with human-paced pauses.
//
// Requires Node >= 22.13 (the backend uses node:sqlite) and a built desktop app
// under desktop/app/build (this script builds it if missing).
import { build } from "esbuild";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs/promises";
import { existsSync } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const appDir = path.join(root, "desktop", "app");
const outDir = path.join(here, "out");
const config = createRequire(import.meta.url)("./config.cjs");
const { pace, dashboard: plan } = config;

// Resolve playwright + electron from the desktop app's node_modules.
const requireApp = createRequire(path.join(appDir, "package.json"));
const { _electron: electron } = requireApp("playwright");
const electronPath = requireApp("electron");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (msg) => console.log(`[demo:dashboard] ${msg}`);

function ensureDesktopBuild() {
  const force = process.argv.includes("--build");
  if (!force && existsSync(path.join(appDir, "build", "main.cjs"))) return;
  log("building desktop app (testing mode)...");
  const chain = [
    "tsc -p tsconfig.electron.json",
    "vite build --mode testing",
    "node scripts/build-electron.mjs",
  ].join(" && ");
  const r = spawnSync(chain, { cwd: appDir, shell: true, stdio: "inherit" });
  if (r.status !== 0) throw new Error("desktop app build failed");
}

async function startBackend({ directory, token, port }) {
  // Bundle the backend to CJS and run it in-process, exactly like the smoke test.
  const bundle = path.join(directory, "backend.cjs");
  await build({
    entryPoints: [path.join(appDir, "..", "backend", "server.ts")],
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node22",
    outfile: bundle,
  });
  const { startDashboardBackend } = createRequire(import.meta.url)(bundle);
  return startDashboardBackend({
    databasePath: path.join(directory, "dashboard.sqlite"),
    token,
    port,
    demoScenarios: true,
  });
}

async function main() {
  ensureDesktopBuild();
  await fs.mkdir(outDir, { recursive: true });

  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "drawbridge-demo-"));
  const token = randomBytes(32).toString("hex");
  let backend;
  let app;
  try {
    backend = await startBackend({ directory, token, port: 0 });
    const port = new URL(backend.endpoint).port;
    await fs.writeFile(path.join(directory, "pairing-token"), token);
    log(`backend on ${backend.endpoint} (isolated data dir ${directory})`);

    const env = { ...process.env, DRAWBRIDGE_DATA_DIR: directory, DRAWBRIDGE_PORT: port };
    delete env.ELECTRON_RUN_AS_NODE;
    app = await electron.launch({ executablePath: electronPath, args: ["."], cwd: appDir, env, timeout: 30000 });
    const page = await app.firstWindow();
    await page.waitForLoadState("domcontentloaded");
    await sleep(pace.startupMs);

    // Load the chosen demo dataset through the renderer's demo bridge.
    log(`loading scenario "${plan.scenario}"`);
    const loaded = await page.evaluate(
      (name) => window.drawbridge?.loadScenario?.(name) ?? { ok: false, error: "no demo bridge" },
      plan.scenario,
    );
    if (!loaded || loaded.ok === false) {
      log(`warning: scenario did not load (${loaded && loaded.error}); continuing with saved data`);
    }
    // Home already fetched (empty) before the scenario loaded, and it has no
    // Refresh button. Reload so every screen fetches the populated dataset.
    await page.reload();
    await page.waitForLoadState("domcontentloaded");
    await sleep(pace.startupMs);

    const shot = async (name) => {
      if (plan.screenshots) await page.screenshot({ path: path.join(outDir, `${name}.png`) });
    };

    for (const screen of plan.tour) {
      await visit(page, screen, shot);
      await sleep(pace.beatMs);
    }

    // End back on Home.
    await clickIfPresent(page, "Home");
    await sleep(pace.beatMs);
    log(`done. screenshots in ${outDir}`);
  } finally {
    if (app) await app.close();
    if (backend) await backend.close().catch(() => {});
    await fs.rm(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
}

async function visit(page, screen, shot) {
  log(`visiting ${screen}`);
  if (screen === "projects") {
    // The Home screen opens the projects panel via a "Projects" text button.
    await clickIfPresent(page, "Projects");
    await sleep(pace.clickMs);
    await shot("projects");
    // Open the first project's history, if there is one.
    const open = page.getByRole("button", { name: "Open History", exact: true }).first();
    if (await open.count()) {
      await open.click();
      await sleep(pace.beatMs);
      await shot("projects-history");
    }
    return;
  }
  const label = screen[0].toUpperCase() + screen.slice(1);
  await clickIfPresent(page, label);
  await sleep(pace.clickMs);
  await shot(screen);

  if (screen === "history") {
    // Expand the most recent check to show the answer + feedback.
    const toggle = page.locator(".history-check-toggle").first();
    if (await toggle.count()) {
      await toggle.click();
      await sleep(pace.beatMs);
      await shot("history-expanded");
    }
  }
}

async function clickIfPresent(page, name) {
  const button = page.getByRole("button", { name, exact: true }).first();
  try {
    await button.waitFor({ state: "visible", timeout: 4000 });
    await button.click();
  } catch {
    log(`note: "${name}" not available on this screen; skipping`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
