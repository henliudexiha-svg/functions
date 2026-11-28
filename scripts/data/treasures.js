/**
 * 筑基奇物数据表（单一数据源）。
 * 整合原 djsx.mcfunction 中的 19 种筑基奇物物品消耗、属性加成与常驻效果，以及展示名称。
 *
 * @typedef {{
 *   id: number,
 *   itemId: string,
 *   name: string,
 *   stats: Record<string, number>,
 *   effects?: Array<{ type: string, amplifier: number }>,
 * }} TreasureDefinition
 */

/** @type {readonly TreasureDefinition[]} */
export const TREASURES = Object.freeze([
  { id: 1, itemId: "zj:zjqw14", name: "§a虬龙枝", stats: { maxHealth: 500, maxMana: 100, healthRegen: 20, manaRegen: 10 } },
  { id: 2, itemId: "zj:zjqw15", name: "§6锈剑道玄", stats: { defense: 20, attack: 20, lifeSteal: 10 } },
  { id: 3, itemId: "zj:zjqw16", name: "§0天煞剑意", stats: { maxHealth: -100, maxMana: -100, healthRegen: -5, manaRegen: -1, attack: 100, criticalChance: 20, criticalDamage: 99 } },
  { id: 4, itemId: "zj:zjqw17", name: "§5附魔金苹果", stats: { maxHealth: 100, maxMana: 100, healthRegen: 30, manaRegen: 15, defense: 30 } },
  { id: 5, itemId: "zj:zjqw18", name: "§2不眠瞳", stats: { maxHealth: 500, maxMana: 300, manaRegen: 25 }, effects: [{ type: "minecraft:night_vision", amplifier: 0 }, { type: "minecraft:speed", amplifier: 1 }] },
  { id: 6, itemId: "zj:zjqw19", name: "§b沧海珠", stats: { maxMana: 1333 } },
  { id: 7, itemId: "zj:zjqw1", name: "§a青藤心露", stats: { maxHealth: 600, healthRegen: 50 } },
  { id: 8, itemId: "zj:zjqw2", name: "§c血眼", stats: { maxHealth: 666, attack: 66, lifeSteal: 6 }, effects: [{ type: "minecraft:night_vision", amplifier: 0 }] },
  { id: 9, itemId: "zj:zjqw3", name: "§4黄苹果", stats: { maxHealth: 1110, defense: 11, healthRegen: 12, manaRegen: 11 } },
  { id: 10, itemId: "zj:zjqw4", name: "§f奇物4", stats: {} },
  { id: 11, itemId: "zj:zjqw5", name: "§f飘零梅", stats: { maxHealth: -300, criticalDamage: 70, healthRegen: 10, trueDamage: 20 } },
  { id: 12, itemId: "zj:zjqw6", name: "§f烬海遗骨", stats: { maxHealth: 400, trueDamage: 40, criticalChance: 15, defense: -25 } },
  { id: 13, itemId: "zj:zjqw7", name: "§f无相天章", stats: { maxMana: 300, manaRegen: 15, evasion: 5, attack: -20 } },
  { id: 14, itemId: "zj:zjqw8", name: "§f赤曜古藤", stats: { attack: 30, healthRegen: 25, lifeSteal: 10, maxHealth: -400 } },
  { id: 15, itemId: "zj:zjqw9", name: "§f听潮玉简", stats: { maxHealth: 650, maxMana: 120, manaRegen: 10 } },
  { id: 16, itemId: "zj:zjqw10", name: "§f山川百脉阵图", stats: { defense: 10, maxMana: 200, manaRegen: 20 } },
  { id: 17, itemId: "zj:zjqw11", name: "§f烈炎羽", stats: { attack: 91, trueDamage: 10, criticalDamage: 30, maxHealth: -400 } },
  { id: 18, itemId: "zj:zjqw12", name: "§f行云碑", stats: { maxHealth: 450, defense: 75 } },
  { id: 19, itemId: "zj:zjqw13", name: "§f灵怒火", stats: { attack: 60, healthRegen: -5, criticalChance: 35, criticalDamage: 50, defense: -30 } },
]);

/** @type {Map<number, TreasureDefinition>} */
export const TREASURE_BY_ID = new Map(TREASURES.map((t) => [t.id, t]));
/** @type {Map<string, TreasureDefinition>} */
export const TREASURE_BY_ITEM = new Map(TREASURES.map((t) => [t.itemId, t]));

/** @param {number} id */
export function formatTreasureLabel(id) {
  const treasure = TREASURE_BY_ID.get(id);
  return treasure ? `【${treasure.name}§r】` : "";
}
