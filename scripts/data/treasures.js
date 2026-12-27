/**
 * 筑基奇物数据表（单一数据源）。
 * 整合原 djsx.mcfunction 中的 19 种筑基奇物物品消耗、属性加成与常驻效果，以及展示名称。
 *
 * @typedef {{
 *   id: number,
 *   itemId: string,
 *   name: string,
 *   rarity?: string,
 *   description?: string[],
 *   stats: Record<string, number>,
 *   effects?: Array<{ type: string, amplifier: number }>,
 * }} TreasureDefinition
 */

/** @type {readonly TreasureDefinition[]} */
export const TREASURES = Object.freeze([
  { id: 1, itemId: "zj:zjqw14", rarity: "C+", description: ["虬龙枝，由一似龙枯枝，", "成长为完整的繁盛大树。", "绿叶树枝在光芒中飘摇，", "宛若千万头龙齐舞。", "置于背包，突破筑基期时生效。"], name: "§a虬龙枝", stats: { maxHealth: 500, maxMana: 100, healthRegen: 20, manaRegen: 10 } },
  { id: 2, itemId: "zj:zjqw15", rarity: "C+", description: ["锈迹斑斑，剑身残缺，", "却隐隐散发古老剑意。", "其内藏玄道碎片，沉寂万载，", "一旦祭炼，剑意冲霄，可助修士构筑无上道基。", "置于背包，突破筑基期时生效。"], name: "§6锈剑道玄", stats: { defense: 20, attack: 20, lifeSteal: 10 } },
  { id: 3, itemId: "zj:zjqw16", rarity: "B+", description: ["狂暴黑煞伴疯癫剑意", "自成螺旋扭曲之力撕乱丹田灵气", "煞气宏动若噬心", "唯凭蓝炎稳定方可助筑基成道。", "置于背包，突破筑基期时生效。"], name: "§0天煞剑意", stats: { maxHealth: -100, maxMana: -100, healthRegen: -5, manaRegen: -1, attack: 100, criticalChance: 20, criticalDamage: 99 } },
  { id: 4, itemId: "zj:zjqw17", rarity: "C++", description: ["蕴含天地法制的奇果，金光灿灿", "入口即化，能淬体洗髓，稳固道基", "并且有强大的生机力。", "置于背包，突破筑基期时生效。"], name: "§5附魔金苹果", stats: { maxHealth: 100, maxMana: 100, healthRegen: 30, manaRegen: 15, defense: 30 } },
  { id: 5, itemId: "zj:zjqw18", rarity: "B", description: ["昼夜睁目不闭，瞳中蕴火似星，", "燃尽杂念，照破幻境。", "得之者神识常明，魂魄坚凝，可清醒观道百日不眠，", "为凝炼道基之至宝。", "置于背包，突破筑基期时生效。"], name: "§2不眠瞳", stats: { maxHealth: 500, maxMana: 300, manaRegen: 25 }, effects: [{ type: "minecraft:night_vision", amplifier: 0 }, { type: "minecraft:speed", amplifier: 1 }] },
  { id: 6, itemId: "zj:zjqw19", rarity: "C+", description: ["有沧海逝，自有沧海生。", "置于背包，突破筑基期时生效。"], name: "§b沧海珠", stats: { maxMana: 1333 } },
  { id: 7, itemId: "zj:zjqw1", rarity: "C+", description: ["千年古藤断裂处渗出的汁液凝成的胶珠", "色泽莹绿如新叶，触之温润不冰", "凑近能闻到雨后林间的清润气息", "使得气血流转加快，伤口愈合速度远超常人", "置于背包，突破筑基期时生效。"], name: "§a青藤心露", stats: { maxHealth: 600, healthRegen: 50 } },
  { id: 8, itemId: "zj:zjqw2", rarity: "B", description: ["古战场尸骸中凝出的暗红瞳石", "触之温热似含未冷怨念，凝视时心神微颤", "炼化后目力穿透迷雾瘴气，暗处视物如白昼", "气血翻涌时能提前察觉杀机，趋避无形之险", "置于背包，突破筑基期时生效。"], name: "§c血眼", stats: { maxHealth: 666, attack: 66, lifeSteal: 6 }, effects: [{ type: "minecraft:night_vision", amplifier: 0 }] },
  { id: 9, itemId: "zj:zjqw3", rarity: "C", description: ["汲命衍寿果，服之可长生。", "这不就是一个普通的黄苹果吗？", "置于背包，突破筑基期时生效。"], name: "§4黄苹果", stats: { maxHealth: 1110, defense: 11, healthRegen: 12, manaRegen: 11 } },
  { id: 10, itemId: "zj:zjqw4", name: "§f奇物4", stats: {} },
  { id: 11, itemId: "zj:zjqw5", rarity: "C", description: ["雪覆千山冷，梅开一树新。", "寒枝栖瘦影，何日返故林？", "置于背包，突破筑基期时生效。"], name: "§f飘零梅", stats: { maxHealth: -300, criticalDamage: 70, healthRegen: 10, trueDamage: 20 } },
  { id: 12, itemId: "zj:zjqw6", rarity: "C", description: ["劫火焚潮海亦枯，余灰深处葬仙骨。", "千年不灭幽蓝焰，一寸残骸照夜途。", "置于背包，突破筑基期时生效。"], name: "§f烬海遗骨", stats: { maxHealth: 400, trueDamage: 40, criticalChance: 15, defense: -25 } },
  { id: 13, itemId: "zj:zjqw7", rarity: "C", description: ["无字天书落九霄，万般道法一朝消。", "有形皆是红尘相，心照空明见本真。", "置于背包，突破筑基期时生效。"], name: "§f无相天章", stats: { maxMana: 300, manaRegen: 15, evasion: 5, attack: -20 } },
  { id: 14, itemId: "zj:zjqw8", rarity: "C", description: ["赤藤盘日饮金乌，枝走熔岩叶吐朱。", "根系地心千载火，花开一瞬焚天炉。", "置于背包，突破筑基期时生效。"], name: "§f赤曜古藤", stats: { attack: 30, healthRegen: 25, lifeSteal: 10, maxHealth: -400 } },
  { id: 15, itemId: "zj:zjqw9", rarity: "C", description: ["玉简横陈听海声，潮生潮落刻枯荣。", "一篇写尽千秋浪，静坐犹闻万壑鸣。", "置于背包，突破筑基期时生效。"], name: "§f听潮玉简", stats: { maxHealth: 650, maxMana: 120, manaRegen: 10 } },
  { id: 16, itemId: "zj:zjqw10", rarity: "C", description: ["万里山河入画图，百川地脉聚一书。", "阵起群峰连海岳，势穷天地亦难枯。", "置于背包，突破筑基期时生效。"], name: "§f山川百脉阵图", stats: { defense: 10, maxMana: 200, manaRegen: 20 } },
  { id: 17, itemId: "zj:zjqw11", rarity: "C", description: ["赤羽飘零火自生，怒心一动焚长空。", "炎光展翼惊云外，一缕飞灰落晚风。", "置于背包，突破筑基期时生效。"], name: "§f烈炎羽", stats: { attack: 91, trueDamage: 10, criticalDamage: 30, maxHealth: -400 } },
  { id: 18, itemId: "zj:zjqw12", rarity: "C", description: ["石碑无语云自行，春风化雨润无声。", "聚散由心身似幻，长空万里不留形。", "置于背包，突破筑基期时生效。"], name: "§f行云碑", stats: { maxHealth: 450, defense: 75 } },
  { id: 19, itemId: "zj:zjqw13", rarity: "C", description: ["六欲为薪怒作炉，灵炎随心照幽都。", "喜悲惧思皆成焰，火到极时心却无。", "置于背包，突破筑基期时生效。"], name: "§f灵怒火", stats: { attack: 60, healthRegen: -5, criticalChance: 35, criticalDamage: 50, defense: -30 } },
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
