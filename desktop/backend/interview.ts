import { randomUUID } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { isCliProvider, runCliPrompt } from "../../src/cliRunner";
import type { FileEvent, MasteryEvent, ProfileEvent, ReviewEvent, SettingsEvent } from "../../src/dashboard/protocol";
import type { Provider } from "../../src/types";
import type { DashboardDatabase } from "./database";

export type InterviewRole = "internship" | "new-grad";
export type InterviewFeedback = {
  accuracy: string; depth: string; tradeoffs: string; clarity: string;
  summary: string; better: string; score: number;
};
export type InterviewView = {
  id: string; projectId: string; projectName: string; role: InterviewRole;
  minutes: 10 | 20 | 30; concepts: string[]; startedAt: number; endsAt: number;
  status: "active" | "complete"; index: number; total: number; modelNote: string | null;
  pending: { title: string; question: string; followUp: boolean } | null;
  stages: { title: string; concepts: string[]; turns: { question: string; answer: string }[]; feedback: InterviewFeedback | null }[];
};
export type InterviewSummary = {
  id: string; projectId: string; projectName: string; concepts: string[];
  startedAt: number; status: "active" | "complete"; minutes: number; score: number | null;
};
export type InterviewPrep = {
  projectId: string; projectName: string; interviewDate: string;
  files: { path: string; core: boolean; aiWritten: boolean; concepts: string[]; topic: string }[];
  focus: { concept: string; detail: string }[];
};

type StageId = "pitch" | "architecture" | "weak-spot" | "tradeoff" | "what-if" | "reflection";
type Stage = {
  id: StageId; title: string; focus: "weak" | "general"; concepts: string[];
  lookFor: string; turns: { question: string; answer: string | null }[]; feedback: InterviewFeedback | null;
};
type Brief = {
  projectName: string; interviewDate: string; role: InterviewRole;
  files: InterviewPrep["files"];
  edges: { fromPath: string; toPath: string; kind: string }[];
  focus: { concept: string; detail: string }[];
  misses: { concept: string; file: string; note: string }[];
};
type Session = {
  id: string; installationId: string; projectId: string; projectName: string;
  role: InterviewRole; minutes: 10 | 20 | 30; concepts: string[];
  startedAt: number; updatedAt: number; status: "active" | "complete";
  stageIndex: number; maxFollowUps: number; modelNote: string | null;
  brief: Brief; stages: Stage[];
};

const PLAN: Record<10 | 20 | 30, { id: StageId; title: string; focus: "weak" | "general" }[]> = {
  10: [
    { id: "pitch", title: "Pitch", focus: "general" },
    { id: "weak-spot", title: "Weak-spot deep-dive", focus: "weak" },
    { id: "tradeoff", title: "Tradeoff", focus: "weak" },
  ],
  20: [
    { id: "pitch", title: "Pitch", focus: "general" },
    { id: "architecture", title: "Architecture trace", focus: "general" },
    { id: "weak-spot", title: "Weak-spot deep-dive", focus: "weak" },
    { id: "tradeoff", title: "Tradeoff", focus: "weak" },
    { id: "what-if", title: "What-if", focus: "weak" },
    { id: "reflection", title: "Reflection", focus: "general" },
  ],
  30: [
    { id: "pitch", title: "Pitch", focus: "general" },
    { id: "architecture", title: "Architecture trace", focus: "weak" },
    { id: "weak-spot", title: "Weak-spot deep-dive", focus: "weak" },
    { id: "tradeoff", title: "Tradeoff", focus: "weak" },
    { id: "what-if", title: "What-if", focus: "weak" },
    { id: "reflection", title: "Reflection", focus: "general" },
  ],
};

const FOLLOW = [
  "That would not satisfy an interviewer. Name the file or function and what it actually does.",
  "What else did you consider, and why did you reject it?",
];

export function needsFollowUp(answer: string, asked: number, max: number): boolean {
  if (asked >= max) return false;
  const words = answer.trim().split(/\s+/).filter(Boolean);
  if (words.length < 18) return true;
  return asked === 0 && words.length < 40 && !/\b(because|so that|instead|rather than|trade-?off|in order to)\b/i.test(answer);
}

function clip(value: string, max: number): string {
  return value.length <= max ? value : value.slice(0, max);
}

function present(session: Session): InterviewView {
  const current = session.status === "active" ? session.stages[session.stageIndex] : undefined;
  const open = current?.turns.find((turn) => turn.answer === null);
  return {
    id: session.id, projectId: session.projectId, projectName: session.projectName,
    role: session.role, minutes: session.minutes, concepts: session.concepts,
    startedAt: session.startedAt, endsAt: session.startedAt + session.minutes * 60000,
    status: session.status,
    index: session.status === "complete" ? session.stages.length : session.stageIndex + 1,
    total: session.stages.length, modelNote: session.modelNote,
    pending: open ? { title: current!.title, question: open.question, followUp: current!.turns.length > 1 } : null,
    stages: session.stages.filter((stage) => stage.feedback).map((stage) => ({
      title: stage.title, concepts: stage.concepts,
      turns: stage.turns.filter((turn) => turn.answer !== null).map((turn) => ({ question: turn.question, answer: turn.answer as string })),
      feedback: stage.feedback,
    })),
  };
}

function summary(session: Session): InterviewSummary {
  const scores = session.stages.map((stage) => stage.feedback?.score).filter((score): score is number => typeof score === "number");
  return {
    id: session.id, projectId: session.projectId, projectName: session.projectName,
    concepts: session.concepts, startedAt: session.startedAt, status: session.status,
    minutes: session.minutes, score: scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null,
  };
}

function buildBrief(db: DashboardDatabase, projectId: string, role: InterviewRole, selected: string[]): Brief | null {
  const project = db.projects().find((item) => item.id === projectId);
  if (!project) return null;
  const reviews = db.history(500, 0, projectId);
  const paths = new Set(reviews.map((review) => review.filePath).filter((file): file is string => !!file));
  const known = (db.files() as FileEvent[]).filter((file) => paths.size === 0 || paths.has(file.path));
  const files = known.slice(0, 12).map((file) => ({
    path: file.path, core: file.core === true, aiWritten: file.aiWritten === true,
    concepts: file.concepts.slice(0, 6), topic: file.topic || "",
  }));
  const totals = new Map<string, { score: number; count: number; note: string; file: string }>();
  for (const review of reviews) {
    if (review.score === null) continue;
    for (const concept of review.concepts) {
      const row = totals.get(concept) ?? { score: 0, count: 0, note: "", file: review.filePath ?? "" };
      row.score += review.score; row.count += 1;
      if (!row.note && review.outcome === "fail") row.note = review.misconception || review.feedback;
      if (!row.file && review.filePath) row.file = review.filePath;
      totals.set(concept, row);
    }
  }
  const mastery = new Map((db.mastery() as MasteryEvent[]).map((row) => [row.concept, row.mastery]));
  const focus = [...totals.entries()]
    .map(([concept, row]) => ({ concept, average: row.score / row.count, note: row.note, file: row.file, mastery: mastery.get(concept) ?? 1 }))
    .sort((a, b) => (a.mastery - b.mastery) || (a.average - b.average) || (b.note ? 1 : 0) - (a.note ? 1 : 0))
    .slice(0, 8)
    .map((row) => ({
      concept: row.concept,
      detail: `${Math.round(row.average * 100)}% on checks${row.note ? " · " + clip(row.note, 140) : ""}`,
    }));
  for (const concept of selected) {
    if (!focus.some((item) => item.concept === concept)) focus.unshift({ concept, detail: "Selected for this session" });
  }
  const settings = db.settings() as SettingsEvent | null;
  const profile = db.profile() as ProfileEvent | null;
  const misses = [...totals.entries()]
    .filter(([, row]) => row.note)
    .slice(0, 6)
    .map(([concept, row]) => ({ concept, file: row.file, note: clip(row.note, 300) }));
  return {
    projectName: project.name || "this project", role,
    interviewDate: settings?.interviewDate || profile?.interviewDate || "",
    files, focus: focus.slice(0, 8), misses,
    edges: db.edges().filter((edge) => paths.size === 0 || paths.has(edge.fromPath) || paths.has(edge.toPath)).slice(0, 8),
  };
}

function weakestFile(brief: Brief) {
  const weak = new Set(brief.focus.map((item) => item.concept));
  return [...brief.files].sort((a, b) => rankFile(b, weak) - rankFile(a, weak))[0];
}

function rankFile(file: InterviewPrep["files"][number], weak: Set<string>): number {
  return (file.aiWritten ? 2 : 0) + (file.core ? 1 : 0) + (file.concepts.some((concept) => weak.has(concept)) ? 3 : 0);
}

function questionFor(id: StageId, brief: Brief): { question: string; lookFor: string; concepts: string[] } {
  const name = clip(brief.projectName, 80);
  const file = weakestFile(brief);
  const concept = brief.focus[0]?.concept ?? file?.concepts[0] ?? "the core design";
  const edge = brief.edges.find((item) => file && (item.fromPath === file.path || item.toPath === file.path)) ?? brief.edges[0];
  const role = brief.role === "internship" ? "an internship" : "a new-grad role";
  if (id === "pitch") return {
    concepts: ["project"],
    question: `Tell me about ${name} in about 60 seconds. What does it do, who is it for, and what did you personally own? Answer as someone interviewing for ${role}.`,
    lookFor: `A short pitch: purpose, user, stack or main files, and the student's own role. Project files: ${brief.files.map((item) => item.path).join(", ") || "none recorded"}.`,
  };
  if (id === "architecture") return {
    concepts: file?.concepts.slice(0, 2) ?? ["architecture"],
    question: edge
      ? `Walk me through what happens between ${edge.fromPath} and ${edge.toPath}. Which file owns which decision?`
      : `Walk me through one core action in ${name}, from the entry point to the data it writes.`,
    lookFor: "Name the files in order, what each one is responsible for, and what data crosses the boundary.",
  };
  if (id === "weak-spot") return {
    concepts: [concept],
    question: file
      ? `How does ${file.topic || concept} work in ${file.path}? What happens on the failure path?`
      : `You have missed ${concept} before. Explain how it works in ${name} and what fails if you get it wrong.`,
    lookFor: `Behavior of ${concept}${file ? " in " + file.path : ""}. ${brief.misses[0]?.note ?? "Use the recorded file map, not an invented implementation."}`,
  };
  if (id === "tradeoff") return {
    concepts: [concept],
    question: `Why this design for ${concept} in ${name}, instead of the obvious alternative? What changes at 10k users?`,
    lookFor: "Name the choice, one rejected alternative, and a concrete limit.",
  };
  if (id === "what-if") return {
    concepts: [concept],
    question: file
      ? `Users report a bug around ${file.path}. Where do you look first, and what would you check before changing code?`
      : `Users report wrong data in ${name}. Where do you look first?`,
    lookFor: "A first file or check, the invariant they would verify, and what evidence would confirm it.",
  };
  return {
    concepts: ["ownership"],
    question: `What was the hardest part of ${name}? Where did you use AI, and what did you still have to understand yourself?`,
    lookFor: "A specific hard part, an honest account of AI use, and what the student can explain without the model.",
  };
}

function drafted(brief: Brief, minutes: 10 | 20 | 30): Stage[] {
  return PLAN[minutes].map((spec) => {
    const written = questionFor(spec.id, brief);
    return { ...spec, concepts: written.concepts, lookFor: written.lookFor, turns: [{ question: written.question, answer: null }], feedback: null };
  });
}

function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = fenced?.[1]?.trim() ?? text;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(raw.slice(start, end + 1)); } catch { return null; }
}

function applyModelQuestions(stages: Stage[], text: string): Stage[] | null {
  const parsed = extractJson(text) as { questions?: unknown } | null;
  if (!parsed || !Array.isArray(parsed.questions)) return null;
  const byStage = new Map(stages.map((stage) => [stage.id, stage]));
  let used = 0;
  for (const item of parsed.questions) {
    if (!item || typeof item !== "object") continue;
    const row = item as { stage?: unknown; question?: unknown; lookFor?: unknown; concepts?: unknown };
    const stage = typeof row.stage === "string" ? byStage.get(row.stage as StageId) : undefined;
    if (!stage || typeof row.question !== "string" || row.question.trim().length < 8) continue;
    stage.turns[0].question = clip(row.question.trim(), 800);
    if (typeof row.lookFor === "string" && row.lookFor.trim()) stage.lookFor = clip(row.lookFor.trim(), 800);
    if (Array.isArray(row.concepts)) stage.concepts = row.concepts.filter((concept) => typeof concept === "string").slice(0, 4);
    used += 1;
  }
  return used >= Math.min(3, stages.length) ? stages : null;
}

export function gradeFromMap(answer: string, lookFor: string, files: string[]): InterviewFeedback {
  const text = answer.trim();
  const words = text.split(/\s+/).filter(Boolean);
  const mentioned = files.filter((file) => {
    const base = file.split("/").pop()?.toLowerCase() ?? file.toLowerCase();
    const hay = text.toLowerCase();
    return hay.includes(file.toLowerCase()) || (base.length > 2 && hay.includes(base));
  });
  const why = /\b(because|so that|instead|rather than|trade-?off|in order to)\b/i.test(text);
  const options = /\b(instead|rather|alternative|could have|versus|vs\.?)\b/i.test(text);
  let score = 0.25;
  if (words.length >= 25) score += 0.2;
  if (words.length >= 50) score += 0.1;
  if (mentioned.length) score += 0.2;
  if (why) score += 0.15;
  if (options) score += 0.1;
  score = Math.min(1, Math.round(score * 100) / 100);
  return {
    accuracy: mentioned.length
      ? `You named ${mentioned[0]}. This grade only has the recorded file map, so check that claim against the file before a real interview.`
      : "You did not name a file from the recorded map, so this answer is not tied to the code DrawBridge has seen.",
    depth: why ? "You gave a reason, which is what an interviewer is listening for." : "Add why, not only what. Name the cause and the result.",
    tradeoffs: options ? "You named another option." : "Name one other option and what would change if you used it.",
    clarity: words.length > 90 ? "Lead with the answer, then one example. Cut the rest." : words.length < 18 ? "Too short. Use a few spoken sentences." : "The length is about right for a spoken answer.",
    summary: (score >= 0.7 ? "This shape would hold up if the details match the code." : "A stronger answer is more specific and includes a tradeoff.") + " Graded from the project map.",
    better: lookFor, score,
  };
}

const PROVIDERS = new Set(["openai", "anthropic", "gemini", "ollama", "claude-cli", "cursor-cli", "codex-cli", "gemini-cli", "copilot-cli"]);

function readKey(provider: string, keyDir: string): string | null {
  const env: Record<string, string | undefined> = {
    openai: process.env.OPENAI_API_KEY, anthropic: process.env.ANTHROPIC_API_KEY, gemini: process.env.GEMINI_API_KEY,
  };
  const fromEnv = process.env.DRAWBRIDGE_LLM_KEY || env[provider];
  if (fromEnv?.trim()) return fromEnv.trim();
  try {
    const file = fs.readFileSync(path.join(keyDir, "llm-key"), "utf8").trim();
    return file || null;
  } catch { return null; }
}

async function postJson(url: string, headers: Record<string, string>, body: unknown): Promise<string | null> {
  const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(90000) });
  if (!response.ok) return null;
  return response.text();
}

async function llmText(provider: string, model: string, prompt: string, keyDir: string): Promise<string | null> {
  if (!PROVIDERS.has(provider)) return null;
  const chosen = model.trim();
  try {
    if (provider === "ollama") {
      const raw = await postJson("http://127.0.0.1:11434/api/chat", { "Content-Type": "application/json" }, {
        model: chosen || "qwen2.5-coder:7b", messages: [{ role: "user", content: prompt }], stream: false, format: "json",
      });
      if (!raw) return null;
      const content = (JSON.parse(raw) as { message?: { content?: string } }).message?.content;
      return content || null;
    }
    const named = provider as Provider;
    if (isCliProvider(named)) {
      return (await runCliPrompt(named, prompt, chosen, 90000)).text;
    }
    const key = readKey(provider, keyDir);
    if (!key) return null;
    if (provider === "openai") {
      const raw = await postJson("https://api.openai.com/v1/chat/completions", { Authorization: "Bearer " + key, "Content-Type": "application/json" }, {
        model: chosen || "gpt-4o-mini", temperature: 0.2, response_format: { type: "json_object" },
        messages: [{ role: "user", content: prompt }],
      });
      if (!raw) return null;
      return (JSON.parse(raw) as { choices?: { message?: { content?: string } }[] }).choices?.[0]?.message?.content ?? null;
    }
    if (provider === "anthropic") {
      const raw = await postJson("https://api.anthropic.com/v1/messages", { "x-api-key": key, "anthropic-version": "2023-06-01", "Content-Type": "application/json" }, {
        model: chosen || "claude-3-5-haiku-latest", max_tokens: 2500, temperature: 0.2,
        messages: [{ role: "user", content: prompt }],
      });
      if (!raw) return null;
      return (JSON.parse(raw) as { content?: { text?: string }[] }).content?.[0]?.text ?? null;
    }
    const raw = await postJson(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosen || "gemini-flash-latest")}:generateContent?key=${encodeURIComponent(key)}`, { "Content-Type": "application/json" }, {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
    });
    if (!raw) return null;
    return (JSON.parse(raw) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }).candidates?.[0]?.content?.parts?.[0]?.text ?? null;
  } catch { return null; }
}

function mapPrompt(brief: Brief, minutes: number): string {
  return `You are a skeptical interviewer for a ${brief.role === "internship" ? "software internship" : "new-grad software"} loop${brief.interviewDate ? " on " + brief.interviewDate : ""}.
Write one spoken question per stage. About 60% must press the weak concepts and AI-written or core files. About 40% should feel like a normal project interview, not a list of mistakes.
Use only the map below. Do not invent files, libraries, or algorithms that are not listed. If the map is thin, ask them to walk the project by name.
Return JSON {"questions":[{"stage":"pitch","question":"...","concepts":["..."],"lookFor":"what a strong answer must cover"}]}
Stages: ${PLAN[minutes as 10 | 20 | 30].map((stage) => stage.id).join(", ")}
Map: ${JSON.stringify({ project: brief.projectName, files: brief.files, edges: brief.edges, weak: brief.focus, misses: brief.misses })}`;
}

async function gradeStage(session: Session, stage: Stage, keyDir: string, settings: SettingsEvent | null): Promise<InterviewFeedback> {
  const transcript = stage.turns.filter((turn) => turn.answer).map((turn) => `Q: ${turn.question}\nA: ${turn.answer}`).join("\n");
  const files = session.brief.files.map((file) => file.path);
  const fallback = gradeFromMap(stage.turns.map((turn) => turn.answer ?? "").join("\n"), stage.lookFor, files);
  if (!settings?.provider) return fallback;
  const raw = await llmText(settings.provider, settings.model || "", `Grade one interview answer. Compare claims only to the project map and recorded misses. If they assert a mechanism the map does not support, say so and quote the recorded miss or file. Do not invent code. Score 0 to 1 for how well the answer would land in a real interview.
Return JSON {"accuracy":"","depth":"","tradeoffs":"","clarity":"","summary":"","better":"","score":0.5}
Stage: ${stage.title}
What a strong answer covers: ${stage.lookFor}
Map: ${JSON.stringify({ files: session.brief.files, misses: session.brief.misses })}
Transcript:
${transcript}`, keyDir);
  const parsed = raw ? extractJson(raw) as Partial<InterviewFeedback> | null : null;
  if (!parsed || typeof parsed.summary !== "string" || typeof parsed.score !== "number" || parsed.score < 0 || parsed.score > 1) return fallback;
  const text = (value: unknown, empty: string) => typeof value === "string" && value.trim() ? clip(value.trim(), 2000) : empty;
  return {
    accuracy: text(parsed.accuracy, fallback.accuracy), depth: text(parsed.depth, fallback.depth),
    tradeoffs: text(parsed.tradeoffs, fallback.tradeoffs), clarity: text(parsed.clarity, fallback.clarity),
    summary: text(parsed.summary, fallback.summary), better: text(parsed.better, stage.lookFor),
    score: Math.round(parsed.score * 100) / 100,
  };
}

function load(db: DashboardDatabase, id: string): Session | null {
  const raw = db.loadInterviews().find((item) => {
    try { return (JSON.parse(item) as Session).id === id; } catch { return false; }
  });
  return raw ? JSON.parse(raw) as Session : null;
}

function save(db: DashboardDatabase, session: Session): void {
  session.updatedAt = Date.now();
  db.saveInterview(session.id, session.installationId, session.projectId, session.startedAt, session.updatedAt, session.status, JSON.stringify(session));
}

export function interviewPrep(db: DashboardDatabase, projectId: string): { status: number; body: unknown } {
  const brief = buildBrief(db, projectId, "internship", []);
  if (!brief) return { status: 404, body: { error: "That project has no saved checks yet." } };
  const prep: InterviewPrep = {
    projectId, projectName: brief.projectName, interviewDate: brief.interviewDate, files: brief.files, focus: brief.focus,
  };
  return { status: 200, body: { prep } };
}

export function interviewList(db: DashboardDatabase): { interviews: InterviewSummary[] } {
  return { interviews: db.loadInterviews().map((raw) => summary(JSON.parse(raw) as Session)) };
}

export function interviewRead(db: DashboardDatabase, id: string): { status: number; body: unknown } {
  const session = load(db, id);
  if (!session) return { status: 404, body: { error: "Interview not found" } };
  return { status: 200, body: { interview: present(session) } };
}

export async function interviewStart(db: DashboardDatabase, keyDir: string, body: unknown): Promise<{ status: number; body: unknown }> {
  const input = body as { projectId?: unknown; concepts?: unknown; minutes?: unknown; role?: unknown };
  const minutes = input?.minutes === 10 || input?.minutes === 30 ? input.minutes : input?.minutes === 20 ? 20 : null;
  const role = input?.role === "new-grad" ? "new-grad" : input?.role === "internship" ? "internship" : null;
  const concepts = Array.isArray(input?.concepts) ? input.concepts.filter((item): item is string => typeof item === "string" && item.trim().length > 0 && item.length <= 80).slice(0, 8) : [];
  if (typeof input?.projectId !== "string" || !minutes || !role) return { status: 400, body: { error: "Choose a project, a 10, 20, or 30 minute session, and a role." } };
  const brief = buildBrief(db, input.projectId, role, concepts);
  if (!brief) return { status: 404, body: { error: "That project has no saved checks yet." } };
  let stages = drafted(brief, minutes);
  let modelNote: string | null = "Questions came from your project map. Add the model in the extension, then put its key in ~/.drawbridge/llm-key or the provider's environment variable before starting the backend.";
  const settings = db.settings() as SettingsEvent | null;
  if (settings?.provider) {
    const raw = await llmText(settings.provider, settings.model || "", mapPrompt(brief, minutes), keyDir);
    const merged = raw ? applyModelQuestions(stages, raw) : null;
    if (merged) { stages = merged; modelNote = null; }
    else modelNote = `The ${settings.provider} model was unavailable, so these questions came from the project map.`;
  }
  const now = Date.now();
  const session: Session = {
    id: randomUUID(), installationId: db.interviewOwner(), projectId: input.projectId, projectName: brief.projectName,
    role, minutes, concepts: concepts.length ? concepts : [...new Set(stages.flatMap((stage) => stage.concepts))].slice(0, 8),
    startedAt: now, updatedAt: now, status: "active", stageIndex: 0,
    maxFollowUps: minutes === 10 ? 1 : 2, modelNote, brief, stages,
  };
  save(db, session);
  return { status: 200, body: { interview: present(session) } };
}

export async function interviewAnswer(db: DashboardDatabase, keyDir: string, id: string, body: unknown): Promise<{ status: number; body: unknown }> {
  const session = load(db, id);
  if (!session) return { status: 404, body: { error: "Interview not found" } };
  if (session.status !== "active") return { status: 409, body: { error: "This interview is already finished." } };
  const answer = typeof (body as { answer?: unknown })?.answer === "string" ? (body as { answer: string }).answer.trim() : "";
  if (!answer || answer.length > 8000) return { status: 400, body: { error: "Write an answer first." } };
  const stage = session.stages[session.stageIndex];
  const open = stage?.turns.find((turn) => turn.answer === null);
  if (!stage || !open) return { status: 409, body: { error: "This interview has no open question." } };
  open.answer = answer;
  const expired = Date.now() >= session.startedAt + session.minutes * 60000;
  const asked = stage.turns.filter((turn) => turn.answer !== null).length - 1;
  if (!expired && needsFollowUp(answer, asked, session.maxFollowUps)) {
    stage.turns.push({ question: FOLLOW[Math.min(asked, FOLLOW.length - 1)], answer: null });
    save(db, session);
    return { status: 200, body: { interview: present(session) } };
  }
  stage.feedback = await gradeStage(session, stage, keyDir, db.settings() as SettingsEvent | null);
  session.stageIndex += 1;
  if (expired || session.stageIndex >= session.stages.length) {
    session.status = "complete";
    session.stageIndex = session.stages.length;
  }
  save(db, session);
  return { status: 200, body: { interview: present(session) } };
}
