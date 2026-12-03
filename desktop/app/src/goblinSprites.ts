import type { RankReport } from "../electron/contract";

export const goblinSprites: Record<RankReport["stage"], string> = {
  peasant: "./assets/home/goblin_sprite.png",
  squire: "./assets/home/goblin-squire.png",
  knight: "./assets/home/goblin-knight.png",
  wizard: "./assets/home/goblin-wizard.png",
  king: "./assets/home/goblin-king.png",
};
