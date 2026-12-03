export const GOBLIN_NAME_KEY = "drawbridge-goblin-name";
export const defaultGoblinName = "Grub";

export function cleanGoblinName(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, 24);
}

export function readGoblinName(): string {
  const stored = cleanGoblinName(window.localStorage.getItem(GOBLIN_NAME_KEY) ?? "");
  return stored || defaultGoblinName;
}
