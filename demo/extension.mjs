// Opens an Extension Development Host with your real VS Code profile, so
// Copilot stays signed in. The host loads Comprehension Guard from this repo.
//
//   npm run demo:extension
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const config = createRequire(import.meta.url)("./config.cjs");

const log = (msg) => console.log(`[demo:extension] ${msg}`);

function findVSCode() {
  if (config.extension.editor) return config.extension.editor;
  const candidates = [
    path.join(os.homedir(), "AppData", "Local", "Programs", "Microsoft VS Code", "Code.exe"),
    "C:/Program Files/Microsoft VS Code/Code.exe",
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function vscodeIsOpen() {
  try {
    const r = spawnSync("tasklist", ["/FI", "IMAGENAME eq Code.exe", "/NH"], { encoding: "utf8" });
    return /Code\.exe/i.test(r.stdout || "");
  } catch {
    return false;
  }
}

function ensureExtensionBuild() {
  if (fs.existsSync(path.join(root, "dist", "extension.js"))) return;
  log("building extension (node esbuild.js)...");
  const r = spawnSync("node", ["esbuild.js"], { cwd: root, shell: true, stdio: "inherit" });
  if (r.status !== 0) throw new Error("extension build failed");
}

function trustClaudeFolder(folder) {
  const file = path.join(os.homedir(), ".claude.json");
  let data = {};
  if (fs.existsSync(file)) {
    try {
      data = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      data = {};
    }
  }
  if (!data.projects || typeof data.projects !== "object" || Array.isArray(data.projects)) {
    data.projects = {};
  }
  const current = data.projects[folder] && typeof data.projects[folder] === "object"
    ? data.projects[folder]
    : {};
  current.hasTrustDialogAccepted = true;
  data.projects[folder] = current;
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
  log("marked the demo folder as trusted for Claude Code");
}

function makeWorkspace(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, ".vscode"), { recursive: true });
  fs.writeFileSync(path.join(dir, config.extension.fileName), config.extension.fileSeed, "utf8");
  fs.writeFileSync(
    path.join(dir, ".vscode", "settings.json"),
    JSON.stringify({
      "comprehensionGuard.charThreshold": 40,
      "comprehensionGuard.gradingMode": "multiple-choice",
    }, null, 2),
  );
}

async function main() {
  ensureExtensionBuild();
  const exe = findVSCode();
  if (!exe) {
    console.error("VS Code was not found. Set extension.editor in demo/config.cjs to Code.exe.");
    process.exit(1);
  }
  const userDir = path.join(process.env.APPDATA || "", "Code");
  const extensionsDir = path.join(os.homedir(), ".vscode", "extensions");

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cg-demo-"));
  const wsDir = path.join(tmp, "workspace");
  const guardHome = path.join(tmp, "guard-home");
  fs.mkdirSync(guardHome, { recursive: true });
  makeWorkspace(wsDir);
  trustClaudeFolder(path.resolve(wsDir));
  fs.writeFileSync(path.join(wsDir, ".cg-demo"), "run");
  fs.mkdirSync(path.join(root, "demo", "out"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "demo", "out", "current.json"),
    JSON.stringify({ wsDir: path.resolve(wsDir) }, null, 2),
  );

  const port = 19300 + Math.floor(Math.random() * 600);
  log("using VS Code at " + exe);
  log("opening an Extension Development Host with your signed-in profile");
  log("click Trust folder yourself. The Claude prompt waits until you say go.");
  if (vscodeIsOpen()) {
    log("VS Code is already open, so this attaches a new Extension Development Host window to it");
  }

  const started = Date.now();
  const code = await openDevelopmentHost(exe, {
    wsDir,
    userDir,
    extensionsDir,
    port,
    env: {
      COMPREHENSION_GUARD_HOME: guardHome,
      CG_DEMO_WS: wsDir,
      CG_DEMO_CDP_PORT: String(port),
      CG_DEMO: "1",
      CG_DEMO_QUESTION: config.extension.demoQuestion
        ? JSON.stringify(config.extension.demoQuestion)
        : "",
    },
  });
  // A quick exit means the existing VS Code took the window. Leave the
  // workspace in place so that window can keep using it.
  if (Date.now() - started > 8000) {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  process.exit(code);
}

function openDevelopmentHost(exe, options) {
  return new Promise((resolve) => {
    const child = spawn(exe, [
      options.wsDir,
      "--user-data-dir", options.userDir,
      "--extensions-dir", options.extensionsDir,
      "--extensionDevelopmentPath=" + root,
      "--remote-debugging-port=" + options.port,
      "--disable-workspace-trust",
      "--skip-welcome",
      "--skip-release-notes",
      "--new-window",
    ], { env: { ...process.env, ...options.env }, stdio: "inherit" });
    child.on("exit", (status) => resolve(status ?? 0));
    child.on("error", () => resolve(1));
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
