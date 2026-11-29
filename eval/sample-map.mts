import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeFiles, fileEdges } from "../src/sizing/analyze.ts";

const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "sample-maps");

type Edge = { from: string; to: string; kind: "call" | "import" };

const checkout: Record<string, string> = {
  "src/main.ts": `import { start } from "./app";
export function main() { start(); }
`,
  "src/app.ts": `import { router } from "./routes";
import { openDb } from "./db";
export function start() { openDb(); router(); }
`,
  "src/routes.ts": `import { checkout } from "./handlers";
export function router() { checkout(); }
`,
  "src/handlers.ts": `import { saveOrder } from "./db";
import type { Order } from "./types";
export function checkout(): Order { return saveOrder(); }
`,
  "src/db.ts": `import type { Order } from "./types";
export function openDb() { return true; }
export function saveOrder(): Order { return { id: "1", total: 20 }; }
`,
  "src/types.ts": `export type Order = { id: string; total: number };
`,
};

const course: Record<string, string> = {
  "src/server.ts": `import { createApp } from "./app";
export function boot() { createApp(); }
`,
  "src/app.ts": `import { mountCourses } from "./routes/courses";
import { mountGrades } from "./routes/grades";
import { connect } from "./db/client";
export function createApp() { connect(); mountCourses(); mountGrades(); }
`,
  "src/routes/courses.ts": `import { listCourses, createCourse } from "../services/catalog";
export function mountCourses() { listCourses(); createCourse(); }
`,
  "src/routes/grades.ts": `import { recordGrade } from "../services/grades";
import { requireUser } from "../auth/session";
export function mountGrades() { requireUser(); recordGrade(); }
`,
  "src/services/catalog.ts": `import { query } from "../db/client";
import type { Course } from "../models/course";
export function listCourses(): Course[] { return query("courses"); }
export function createCourse(): Course { return query("insert"); }
`,
  "src/services/grades.ts": `import { query } from "../db/client";
import { average } from "../util/math";
import type { Grade } from "../models/grade";
export function recordGrade(): Grade { average([80, 90]); return query("grade"); }
`,
  "src/auth/session.ts": `import { findUser } from "../db/users";
export function requireUser() { return findUser("ada"); }
`,
  "src/db/client.ts": `export function connect() { return true; }
export function query(sql: string) { return sql ? [] : []; }
`,
  "src/db/users.ts": `import { query } from "./client";
export function findUser(name: string) { return query(name); }
`,
  "src/models/course.ts": `export type Course = { id: string; title: string };
`,
  "src/models/grade.ts": `export type Grade = { courseId: string; score: number };
`,
  "src/util/math.ts": `export function average(values: number[]) {
  let total = 0;
  for (const value of values) total += value;
  return total / values.length;
}
`,
  "src/util/ids.ts": `export function newId() { return "id"; }
`,
};

const batch = ["src/routes/grades.ts", "src/services/grades.ts", "src/db/client.ts", "src/util/math.ts", "src/auth/session.ts"];

function resolveImport(fromFile: string, spec: string, files: Set<string>): string | null {
  if (!spec.startsWith(".")) return null;
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec));
  for (const candidate of [base, base + ".ts", base + ".tsx", base + "/index.ts"]) {
    if (files.has(candidate)) return candidate;
  }
  return null;
}

function importEdges(sources: Record<string, string>): Edge[] {
  const files = new Set(Object.keys(sources));
  const edges: Edge[] = [];
  const seen = new Set<string>();
  for (const [file, source] of Object.entries(sources)) {
    for (const match of source.matchAll(/from\s+["'](\.[^"']+)["']|import\s+["'](\.[^"']+)["']/g)) {
      const spec = match[1] ?? match[2];
      const target = resolveImport(file, spec, files);
      if (!target || target === file) continue;
      const key = file + "\0" + target;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ from: file, to: target, kind: "import" });
    }
  }
  return edges;
}

function shortName(file: string): string {
  return file.replace(/^src\//, "");
}

function layout(files: string[]) {
  const dirs = [...new Set(files.map((file) => path.posix.dirname(file)))];
  dirs.sort();
  const columns = new Map<string, string[]>();
  for (const file of files) {
    const dir = path.posix.dirname(file);
    const list = columns.get(dir) ?? [];
    list.push(file);
    columns.set(dir, list);
  }
  const positions = new Map<string, { x: number; y: number }>();
  const colW = 210;
  const rowH = 78;
  let maxRows = 1;
  dirs.forEach((dir, index) => {
    const list = columns.get(dir) ?? [];
    maxRows = Math.max(maxRows, list.length);
    list.forEach((file, row) => positions.set(file, { x: 40 + index * colW, y: 90 + row * rowH }));
  });
  return { positions, width: 80 + dirs.length * colW, height: 140 + maxRows * rowH };
}

function color(score: number): string {
  if (score >= 0.75) return "#2f6b45";
  if (score >= 0.35) return "#8a6a22";
  return "#7a3b32";
}

function render(title: string, note: string, files: string[], edges: Edge[], scores: Map<string, number>): string {
  const { positions, width, height } = layout(files);
  const nodes = files.map((file) => {
    const pos = positions.get(file)!;
    const score = scores.get(file) ?? 0;
    return `<g><rect x="${pos.x}" y="${pos.y}" rx="10" width="170" height="48" fill="${color(score)}" /><text x="${pos.x + 12}" y="${pos.y + 22}" fill="#f4f7f4" font-size="14" font-family="Segoe UI, sans-serif">${shortName(file)}</text><text x="${pos.x + 12}" y="${pos.y + 38}" fill="#d5e6d8" font-size="12" font-family="Segoe UI, sans-serif">${Math.round(score * 100)}%</text></g>`;
  }).join("");
  const lines = edges.map((edge) => {
    const a = positions.get(edge.from);
    const b = positions.get(edge.to);
    if (!a || !b) return "";
    const x1 = a.x + 170;
    const y1 = a.y + 24;
    const x2 = b.x;
    const y2 = b.y + 24;
    const dash = edge.kind === "import" ? `stroke-dasharray="5 4"` : "";
    const stroke = edge.kind === "import" ? "#8fb59a" : "#f2d48a";
    return `<path d="M ${x1} ${y1} C ${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2} ${y2}" fill="none" stroke="${stroke}" stroke-width="1.6" ${dash} />`;
  }).join("");
  return `<!doctype html><html><body style="margin:0;background:#101411;color:#e7eee8">
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <text x="24" y="32" fill="#bddbc1" font-size="20" font-family="Segoe UI, sans-serif">${title}</text>
      <text x="24" y="54" fill="#9aab9e" font-size="13" font-family="Segoe UI, sans-serif">${note}</text>
      <line x1="24" y1="${height - 28}" x2="52" y2="${height - 28}" stroke="#f2d48a" stroke-width="2"/>
      <text x="58" y="${height - 24}" fill="#c5d4c8" font-size="12" font-family="Segoe UI, sans-serif">call</text>
      <line x1="110" y1="${height - 28}" x2="138" y2="${height - 28}" stroke="#8fb59a" stroke-width="2" stroke-dasharray="5 4"/>
      <text x="146" y="${height - 24}" fill="#c5d4c8" font-size="12" font-family="Segoe UI, sans-serif">import</text>
      <rect x="230" y="${height - 40}" width="14" height="14" fill="#2f6b45"/><text x="250" y="${height - 28}" fill="#c5d4c8" font-size="12" font-family="Segoe UI, sans-serif">understood</text>
      <rect x="340" y="${height - 40}" width="14" height="14" fill="#8a6a22"/><text x="360" y="${height - 28}" fill="#c5d4c8" font-size="12" font-family="Segoe UI, sans-serif">in progress</text>
      <rect x="460" y="${height - 40}" width="14" height="14" fill="#7a3b32"/><text x="480" y="${height - 28}" fill="#c5d4c8" font-size="12" font-family="Segoe UI, sans-serif">not yet</text>
      ${lines}${nodes}
    </svg></body></html>`;
}

async function edgesFor(sources: Record<string, string>, only?: string[]): Promise<{ files: string[]; edges: Edge[] }> {
  const selected = only ? Object.fromEntries(only.map((file) => [file, sources[file]])) : sources;
  const analyzed = await analyzeFiles(Object.entries(selected).map(([file, source]) => ({ file, source })));
  const calls = fileEdges(analyzed).map((edge) => ({ ...edge, kind: "call" as const }));
  const imports = importEdges(selected);
  const files = Object.keys(selected).sort();
  return { files, edges: [...calls, ...imports] };
}

function scoresFor(files: string[], seed: number[]): Map<string, number> {
  const scores = new Map<string, number>();
  files.forEach((file, index) => scores.set(file, seed[index] ?? 0.5));
  return scores;
}

const scenes = [
  {
    file: "checkout.png",
    title: "Small checkout, whole project",
    note: "6 files. Every file has been checked once. Calls are solid, imports are dashed.",
    sources: checkout,
    seed: [0.82, 0.7, 0.55, 0.4, 0.22, 0.9],
  },
  {
    file: "course.png",
    title: "Course app, whole project",
    note: "13 files. This is the potential map if every checked file stayed on it.",
    sources: course,
    seed: [0.8, 0.62, 0.5, 0.33, 0.71, 0.28, 0.44, 0.86, 0.2, 0.77, 0.66, 0.58, 0.15],
  },
  {
    file: "course-batch.png",
    title: "Same course app, one agent edit",
    note: "Only the 5 files in that edit. This is the shape the current batch rule would store.",
    sources: Object.fromEntries(batch.map((file) => [file, course[file]])),
    seed: [0.33, 0.28, 0.86, 0.58, 0.44],
  },
];

await mkdir(outDir, { recursive: true });
const scenesOut = [];
for (const scene of scenes) {
  const { files, edges } = await edgesFor(scene.sources);
  const { positions, width, height } = layout(files);
  const calls = edges.filter((edge) => edge.kind === "call").length;
  const imports = edges.filter((edge) => edge.kind === "import").length;
  scenesOut.push({
    file: scene.file,
    title: scene.title,
    note: scene.note,
    width,
    height,
    nodes: files.map((file) => ({ ...positions.get(file)!, file, label: shortName(file), score: (scoresFor(files, scene.seed).get(file) ?? 0) })),
    edges: edges.map((edge) => ({ ...edge, from: positions.get(edge.from), to: positions.get(edge.to) })),
  });
  console.log(scene.file, files.length + " files", calls + " calls", imports + " imports");
}
await writeFile(path.join(outDir, "scenes.json"), JSON.stringify(scenesOut));
console.log(outDir);
