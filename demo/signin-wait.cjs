// Opens Copilot chat and then waits. The window stays up until you close it,
// so you can sign in without the demo starting or the window closing itself.
const vscode = require("vscode");

async function run() {
  await vscode.commands.executeCommand("workbench.action.chat.openInSidebar");
  console.log("[demo:signin] Copilot chat is open. Sign in there if it asks, then close this window.");
  await new Promise(() => {});
}

module.exports = { run };
