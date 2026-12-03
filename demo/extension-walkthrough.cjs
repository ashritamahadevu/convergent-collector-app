// Runs inside the Extension Development Host (launched by demo/extension.mjs).
// Opens the Claude Code sidebar on the left, asks it to write a function,
// then answers the comprehension check that opens on the right.
const fs = require("fs");
const path = require("path");
const vscode = require("vscode");
const cdpLib = require(path.join(__dirname, "cdp.cjs"));
const config = require("./config.cjs");

const { pace, extension: plan } = config;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (msg) => {
  const line = `[demo:walkthrough] ${msg}`;
  console.log(line);
  const ws = process.env.CG_DEMO_WS;
  if (!ws) return;
  try {
    fs.appendFileSync(path.join(ws, ".cg-demo.log"), line + "\n");
  } catch {
    /* the window can close while a line is being written */
  }
};

const quizTabs = () =>
  vscode.window.tabGroups.all
    .flatMap((g) => g.tabs)
    .filter((t) => t.label === "Comprehension check");
const quizOpen = () => quizTabs().length > 0;

async function waitFor(fn, ms = 6000, step = 100) {
  const end = Date.now() + ms;
  for (;;) {
    try {
      if (await fn()) return true;
    } catch {
      /* keep polling */
    }
    if (Date.now() > end) return false;
    await sleep(step);
  }
}

async function tryCommand(command, ...args) {
  let timer;
  try {
    const result = await Promise.race([
      vscode.commands.executeCommand(command, ...args),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("timed out")), 8000);
      }),
    ]);
    return result === undefined ? true : result !== false;
  } catch (err) {
    log(command + " did not run: " + (err && err.message ? err.message : err));
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function typeIntoWebview(cdp, text) {
  for (let i = 1; i <= text.length; i++) {
    const partial = JSON.stringify(text.slice(0, i));
    const expr = `(() => {
      const ta = document.getElementById("answer-input");
      if (!ta) return false;
      ta.focus();
      ta.value = ${partial};
      ta.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    })()`;
    const ok = await cdp.evalInWebviews(expr);
    if (!ok) return false;
    await sleep(pace.typeMs);
  }
  return true;
}

const composerExpr = `(() => {
  const el = document.querySelector("[contenteditable='plaintext-only'], textarea, [contenteditable='true'], [role='textbox']");
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return null;
  return { x: rect.x + rect.width / 2, y: rect.y + Math.min(24, rect.height / 2) };
})()`;

const sendExpr = `(() => {
  const button = document.querySelector("[aria-label='Send message']");
  if (!button) return null;
  const rect = button.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return null;
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
})()`;

async function webviewOffset(cdp) {
  return (
    (await cdp.evalMain(`(() => {
      const frames = [...document.querySelectorAll("iframe")];
      const frame = frames.find((node) => /claude-code/i.test(node.src || node.name || ""));
      const target = frame || frames.sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
      if (!target) return null;
      const rect = target.getBoundingClientRect();
      return { x: rect.x, y: rect.y };
    })()`)) || { x: 0, y: 0 }
  );
}

async function pointInWebview(cdp, expr) {
  const local = await cdp.evalInWebviews(expr);
  if (!local) return null;
  const offset = await webviewOffset(cdp);
  return { x: local.x + offset.x, y: local.y + offset.y };
}

async function submitClaudePrompt(cdp, prompt) {
  if (!cdp) {
    log("cannot type into Claude without the debug connection");
    return false;
  }
  let box = null;
  for (let attempt = 0; attempt < 40 && !box; attempt++) {
    box = await pointInWebview(cdp, composerExpr);
    if (!box) await sleep(400);
  }
  if (!box) {
    log("Claude's message box did not appear");
    return false;
  }
  log("message box is up; waiting before moving onto it");
  await sleep(3000);
  box = (await pointInWebview(cdp, composerExpr)) || box;
  log("moving onto Claude's message box");
  await pressAt(cdp, box);
  await sleep(400);
  await cdp.send("Input.insertText", { text: prompt });
  await sleep(pace.clickMs);
  const send = await pointInWebview(cdp, sendExpr);
  if (!send) {
    log("Claude's send button was not available");
    return false;
  }
  log("moving onto Send");
  await sleep(800);
  await pressAt(cdp, send);
  return true;
}

async function pressAt(cdp, point) {
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y, buttons: 0 });
  await sleep(400);
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", buttons: 1, clickCount: 1 });
  await sleep(250);
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", buttons: 0, clickCount: 1 });
}

async function waitForCue(ws) {
  const cue = path.join(ws, ".cg-demo-go");
  log("paused. Click Trust folder, start recording, then say go.");
  const deadline = Date.now() + 15 * 60 * 1000;
  while (Date.now() < deadline) {
    if (fs.existsSync(cue)) {
      log("starting the Claude prompt");
      return true;
    }
    await sleep(400);
  }
  log("waited too long to start the prompt");
  return false;
}

async function prepareClaude() {
  const section = vscode.workspace.getConfiguration("workbench");
  const previous = section.get("sideBar.location");
  // Claude Code lives in the secondary sidebar. Moving the primary sidebar
  // right puts that chat on the left, clear of the check.
  await section.update("sideBar.location", "right", vscode.ConfigurationTarget.Global);
  await tryCommand("claude-vscode.sidebar.open");
  return async () => {
    await section.update("sideBar.location", previous ?? undefined, vscode.ConfigurationTarget.Global);
  };
}

async function showMiss(cdp) {
  if (!cdp) return false;
  const choicesReady = await waitFor(async () => {
    return !!(await cdp.evalInWebviews(`(() => document.querySelectorAll(".mcq-option").length > 1)()`));
  }, 20000);
  if (!choicesReady) {
    log("the check did not open as multiple choice");
    return false;
  }
  // The pointer stays where you put it. These holds are for moving between sections.
  log("Show explanation is on screen");
  await sleep(pace.sectionMs);
  const question = global.__cgDemoQuestion;
  const options = question && question.options ? question.options : [];
  const correct = question ? question.correctIndex : -1;
  const wrong = options.findIndex((_, index) => index !== correct);
  if (wrong < 0) {
    log("could not find a wrong choice");
    return false;
  }
  const selected = await cdp.evalInWebviews(`(() => {
    const input = document.querySelector('input[name="mcq"][value="${wrong}"]');
    if (!input) return false;
    input.checked = true;
    return true;
  })()`);
  if (!selected) return false;
  log("a wrong choice is selected");
  await sleep(pace.sectionMs);
  await cdp.evalInWebviews(`(() => { const b = document.getElementById("submit-btn"); if (b) b.click(); return !!b; })()`);
  const missed = await waitFor(async () => {
    return !!(await cdp.evalInWebviews(`(() => {
      const screen = document.getElementById("screen-result-incorrect");
      return !!(screen && !screen.classList.contains("hidden"));
    })()`));
  }, 30000);
  if (!missed) {
    log("the wrong-answer screen did not appear");
    return false;
  }
  log("Bypass and Try again are on screen");
  await sleep(pace.sectionMs);
  await cdp.evalInWebviews(`(() => { const b = document.getElementById("bypass-btn"); if (b) b.click(); return !!b; })()`);
  return true;
}

async function run() {
  const ws = process.env.CG_DEMO_WS;
  let cdp;
  if (process.env.CG_DEMO_CDP_PORT) {
    try {
      cdp = await cdpLib.connect(Number(process.env.CG_DEMO_CDP_PORT));
    } catch (err) {
      log("could not attach for keystrokes: " + err.message);
    }
  }

  await vscode.extensions.getExtension("comprehension-guard.comprehension-guard")?.activate();
  await sleep(pace.startupMs);

  const uri = vscode.Uri.file(path.join(ws, plan.fileName));
  const doc = await vscode.workspace.openTextDocument(uri);
  const editor = await vscode.window.showTextDocument(doc, { preview: false, viewColumn: vscode.ViewColumn.One });
  const end = doc.positionAt(doc.getText().length);
  editor.selection = new vscode.Selection(end, end);
  await sleep(pace.beatMs);

  log("opening the Claude Code sidebar on the left");
  const files = vscode.workspace.getConfiguration("files");
  const previousAutoSave = files.get("autoSave");
  await files.update("autoSave", "off", vscode.ConfigurationTarget.Global);
  const restoreLayout = await prepareClaude();
  const start = await waitForCue(ws);
  try {
    if (!start) return;
    await tryCommand("claude-vscode.newConversation");
    await sleep(pace.clickMs);
    await tryCommand("claude-vscode.focus");
    await sleep(pace.beatMs);
    log("asking Claude Code to write the function");
    await submitClaudePrompt(cdp, plan.prompt);
    const opened = await waitFor(quizOpen, 90000);
    if (!opened) {
      log("the comprehension check did not open; leaving the window so the command can finish");
      return;
    }
    log("comprehension check is open");
    await sleep(pace.beatMs);

    if (plan.outcome === "bypass") {
      log("pressing Bypass");
      await vscode.commands.executeCommand("comprehensionGuard.bypassNext");
    } else if (!(await showMiss(cdp))) {
      log("could not show the wrong answer; pressing Bypass instead");
      await vscode.commands.executeCommand("comprehensionGuard.bypassNext");
    }

    await waitFor(() => !quizOpen(), 5000);
    await sleep(pace.beatMs);
    const landed = doc.getText().includes(plan.expectInFile);
    log(landed ? "the generated code landed in the file" : "the generated code did not land");
    await sleep(pace.beatMs);
  } finally {
    await files.update("autoSave", previousAutoSave ?? undefined, vscode.ConfigurationTarget.Global);
    if (restoreLayout) await restoreLayout();
    if (cdp) cdp.close();
  }
}

module.exports = { run };
