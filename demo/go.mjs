// Releases the paused extension demo after Trust folder has been clicked.
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const sessionPath = path.join(here, "out", "current.json");
const session = JSON.parse(fs.readFileSync(sessionPath, "utf8"));
fs.writeFileSync(path.join(session.wsDir, ".cg-demo-go"), "go");
console.log("[demo:go] starting the Claude prompt");
