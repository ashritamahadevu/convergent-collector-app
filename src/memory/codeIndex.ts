import * as fs from "fs";
import * as path from "path";
import { cosine, embed } from "./vectors";

export type CodeHit = { path: string; name: string; startLine: number; text: string };
export type StoredChunk = CodeHit & { vector: number[] };
export type RagFile = { projectId: string; updatedAt: number; chunks: StoredChunk[] };

const EXCERPT = 500;

export function sharedRagPath(dataDir: string, projectId: string): string {
  return path.join(dataDir, "rag", projectId.replace(/[^a-f0-9]/gi, "") + ".json");
}

export function writeSharedRag(dataDir: string, index: RagFile): void {
  const file = sharedRagPath(dataDir, index.projectId);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(index));
}

export function readSharedRag(dataDir: string, projectId: string): RagFile | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(sharedRagPath(dataDir, projectId), "utf8")) as RagFile;
    if (!parsed || !Array.isArray(parsed.chunks)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function searchChunks(chunks: StoredChunk[], query: string, limit = 4): CodeHit[] {
  const vector = embed(query);
  return chunks
    .map((chunk) => ({ chunk, score: cosine(vector, chunk.vector) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ chunk }) => ({
      path: chunk.path,
      name: chunk.name,
      startLine: chunk.startLine,
      text: chunk.text.length <= EXCERPT ? chunk.text : chunk.text.slice(0, EXCERPT),
    }));
}

export function searchProject(dataDir: string, projectId: string, query: string, limit = 4): CodeHit[] {
  const index = readSharedRag(dataDir, projectId);
  if (!index || !query.trim()) return [];
  return searchChunks(index.chunks, query, limit);
}
