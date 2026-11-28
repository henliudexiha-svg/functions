/**
 * 怪物属性与结构掉落数据表（替代 gw.mcfunction + gw_drops.mcfunction）。
 *
 * @typedef {{
 *   name: string,
 *   maxHealth: number,
 *   attack: number,
 *   defense: number,
 *   healthRegen?: number,
 *   effects?: Array<{ type: string, amplifier: number }>,
 *   drops: Array<{ structure: string, minRoll: number, maxRoll: number }>,
 * }} MobDefinition
 */

/** @type {readonly MobDefinition[]} */
export const MOBS = Object.freeze([
  {
    name: "§7§l蠹蠹虫",
    maxHealth: 70, attack: 5, defense: 0,
    drops: [
      { structure: "ddcr", minRoll: 1, maxRoll: 8000 },
      { structure: "ddcr", minRoll: 1, maxRoll: 6000 },
      { structure: "ddcr", minRoll: 1, maxRoll: 4000 },
      { structure: "ddcr", minRoll: 1, maxRoll: 2000 },
      { structure: "ddcr", minRoll: 1, maxRoll: 1000 },
      { structure: "ddcnj", minRoll: 2000, maxRoll: 6000 },
      { structure: "ddcnj", minRoll: 2000, maxRoll: 5000 },
      { structure: "ddcnj", minRoll: 2000, maxRoll: 3000 },
    ],
  },
  {
    name: "§r§j百年§7§l蠹蠹虫",
    maxHealth: 200, attack: 20, defense: 0,
    drops: [
      { structure: "bnddc1", minRoll: 1, maxRoll: 6000 },
      { structure: "bnddc1", minRoll: 1, maxRoll: 4000 },
      { structure: "bnddc1", minRoll: 1, maxRoll: 2000 },
      { structure: "bnddc2", minRoll: 2500, maxRoll: 4000 },
      { structure: "bnddc2", minRoll: 1500, maxRoll: 3000 },
      { structure: "bnddc4", minRoll: 2500, maxRoll: 8000 },
      { structure: "bnddc4", minRoll: 2500, maxRoll: 5000 },
      { structure: "bnddc4", minRoll: 2500, maxRoll: 3000 },
      { structure: "bnddc3", minRoll: 1, maxRoll: 200 },
    ],
  },
  {
    name: "§a树精",
    maxHealth: 360, attack: 36, defense: 3, healthRegen: 4,
    drops: [
      { structure: "sjdlw1", minRoll: 1, maxRoll: 7000 },
      { structure: "sjdlw1", minRoll: 1, maxRoll: 5000 },
      { structure: "sjdlw1", minRoll: 1, maxRoll: 3000 },
      { structure: "sjdlw1", minRoll: 1, maxRoll: 1000 },
      { structure: "sjdlw2", minRoll: 2500, maxRoll: 5000 },
      { structure: "sjdlw2", minRoll: 2500, maxRoll: 4000 },
      { structure: "sjdlw2", minRoll: 2500, maxRoll: 4000 },
      { structure: "sjdlw3", minRoll: 1, maxRoll: 750 },
    ],
  },
  {
    name: "§a树妖",
    maxHealth: 1200, attack: 125, defense: 15, healthRegen: 12,
    effects: [{ type: "minecraft:speed", amplifier: 1 }],
    drops: [],
  },
  {
    name: "村长的弟弟",
    maxHealth: 250, attack: 13, defense: 4,
    drops: [{ structure: "1/czdditem", minRoll: 1, maxRoll: 10000 }],
  },
  {
    name: "§3§l琉璃鱼",
    maxHealth: 500, attack: 10, defense: 0, healthRegen: 2,
    drops: [
      { structure: "2/lly/llz", minRoll: 1, maxRoll: 3000 },
      { structure: "2/lly/llyr", minRoll: 2000, maxRoll: 5500 },
    ],
  },
  {
    name: "§l玲珑§3琉璃鱼",
    maxHealth: 750, attack: 30, defense: 20, healthRegen: 5,
    drops: [
      { structure: "2/lly/llz", minRoll: 1, maxRoll: 6000 },
      { structure: "2/lly/llyr", minRoll: 1, maxRoll: 10000 },
      { structure: "2/lly/llyr", minRoll: 5000, maxRoll: 7000 },
      { structure: "2/lly/llllz", minRoll: 1, maxRoll: 500 },
    ],
  },
]);

/** @type {Map<string, MobDefinition>} */
export const MOB_BY_NAME = new Map(MOBS.map((m) => [m.name, m]));
