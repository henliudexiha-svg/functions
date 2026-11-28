import { ItemStack, ItemTypes, ScoreboardIdentityType, system, world } from "@minecraft/server";
import { score, setScore } from "./scoreboard.js";

/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {{
 *   type: number, name: string, tier: string, duration: number, manaCost: number, minRealm: number,
 *   attributes: Record<string, number>, baseDivisors: Record<string, number>,
 *   scaleWithOnline: Set<string>, treasureBonus?: { type: number, multiplier: number },
 * }} Technique */

const COMPONENT = "gold:technique";
const MANAGED_TAG = "gold:technique";
const ATTRIBUTES = ["atk", "fy", "hp2", "ll2", "hx", "hl", "xx", "bj", "bs", "mb", "sb", "mz", "bsjm", "zs", "xy"];
/** @type {Map<number, Technique>} */
const techniques = new Map();
/** @type {Map<string, Technique>} */
const books = new Map();

/** @param {number} type */
export function techniqueDetails(type) {
  return techniques.get(type);
}

/** @param {unknown} value @param {string} field @param {number} minimum */
function integer(value, field, minimum) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < minimum || value > 2147483647) {
    throw new Error(`${field}需要填写范围内的整数。`);
  }
  return value;
}

/** @param {unknown} fields @param {string} name @param {number} minimum */
function attributeValues(fields, name, minimum) {
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) {
    throw new Error(`${name}需要填写属性对象。`);
  }
  /** @type {Record<string, number>} */
  const values = {};
  for (const [attribute, value] of Object.entries(fields)) {
    if (!ATTRIBUTES.includes(attribute)) throw new Error(`未知功法属性 ${attribute}。`);
    values[attribute] = integer(value, `${name}.${attribute}`, minimum);
  }
  return values;
}

/** @param {unknown} params @returns {Technique} */
function prepareTechnique(params) {
  if (!params || typeof params !== "object" || Array.isArray(params)) throw new Error("功法组件参数需要是对象。");
  const {
    type, name, tier = "§2练气", duration, manaCost, minRealm = 1, attributes = {},
    scaleWithOnline = [], treasureBonus, baseDivisors = {},
  } =
    /** @type {Record<string, unknown>} */ (params);
  const id = integer(type, "type", 1);
  if (techniques.has(id)) throw new Error(`功法编号 ${id} 已占用。`);
  if (typeof name !== "string" || !name.trim() || typeof tier !== "string" || !tier.trim()) {
    throw new Error("name 和 tier 需要填写名称。");
  }
  if (!Array.isArray(scaleWithOnline) || scaleWithOnline.some(attribute => !ATTRIBUTES.includes(attribute))) {
    throw new Error("scaleWithOnline 需要填写有效的属性名数组。");
  }
  let treasure;
  if (treasureBonus !== undefined) {
    if (!treasureBonus || typeof treasureBonus !== "object" || Array.isArray(treasureBonus)) {
      throw new Error("treasureBonus 需要填写奇物编号和倍率。");
    }
    const { type, multiplier } = /** @type {Record<string, unknown>} */ (treasureBonus);
    treasure = {
      type: integer(type, "treasureBonus.type", 1),
      multiplier: integer(multiplier, "treasureBonus.multiplier", 1),
    };
  }
  return {
    type: id, name: name.trim(), tier: tier.trim(),
    attributes: attributeValues(attributes, "attributes", -2147483648),
    scaleWithOnline: new Set(scaleWithOnline), treasureBonus: treasure,
    baseDivisors: attributeValues(baseDivisors, "baseDivisors", 1),
    duration: integer(duration, "duration", 1), manaCost: integer(manaCost, "manaCost", 0),
    minRealm: integer(minRealm, "minRealm", 1),
  };
}

system.beforeEvents.startup.subscribe(({ itemComponentRegistry }) => {
  itemComponentRegistry.registerCustomComponent(COMPONENT, {});
});

world.afterEvents.worldLoad.subscribe(() => {
  for (const itemType of ItemTypes.getAll()) {
    if (itemType.id.startsWith("minecraft:")) continue;
    try {
      const component = new ItemStack(itemType).getComponent(COMPONENT);
      if (!component) continue;
      const technique = prepareTechnique(component.customComponentParameters.params);
      techniques.set(technique.type, technique);
      books.set(itemType.id, technique);
    } catch (error) {
      console.warn(`[Gold] 物品 ${itemType.id} 的功法声明加载失败：${error}`);
    }
  }
  for (const attribute of ATTRIBUTES) {
    const id = `gf${attribute}`;
    const objective = world.scoreboard.getObjective(id) ?? world.scoreboard.addObjective(id, `功法 ${attribute}`);
    const existing = new Set(objective.getScores()
      .filter(({ participant }) => participant.type === ScoreboardIdentityType.FakePlayer)
      .map(({ participant }) => participant.displayName));
    for (const technique of techniques.values()) {
      const key = `gf${technique.type}`;
      const value = technique.attributes[attribute];
      if (value !== undefined && !existing.has(key)) objective.setScore(key, value);
    }
    const applied = `${attribute}gf`;
    if (!world.scoreboard.getObjective(applied)) world.scoreboard.addObjective(applied, `已应用功法 ${attribute}`);
  }
});

/** @param {Player} player */
export function startTechnique(player) {
  if (player.hasTag("gf") || score(player, "gf") !== 0) return;
  const inventory = player.getComponent("minecraft:inventory")?.container;
  const slot = player.selectedSlotIndex;
  const item = inventory?.getItem(slot);
  const technique = item && books.get(item.typeId);
  if (!technique || score(player, "dj") < technique.minRealm) return;
  const known = world.scoreboard.getObjective("gf");
  const remaining = world.scoreboard.getObjective("gftime");
  if (!known || !remaining) return;

  const previous = remaining.getScore(player) ?? 0;
  known.setScore(player, technique.type);
  try {
    remaining.setScore(player, technique.duration);
    player.addTag("gf");
    if (item.amount === 1) inventory.setItem(slot);
    else {
      item.amount -= 1;
      inventory.setItem(slot, item);
    }
  } catch (error) {
    player.removeTag("gf");
    known.setScore(player, 0);
    remaining.setScore(player, previous);
    throw error;
  }
}

/** @returns {(type: number) => number[]} */
export function createTechniqueScoreReader() {
  /** @type {Map<number, number[]>} */
  const valuesByType = new Map();
  /** @type {Map<string, number>[]} */
  let scores;
  return (type) => {
    const cached = valuesByType.get(type);
    if (cached) return cached;
    scores ??= ATTRIBUTES.map(attribute => {
      const rows = world.scoreboard.getObjective(`gf${attribute}`)?.getScores() ?? [];
      return new Map(rows.filter(({ participant }) => participant.type === ScoreboardIdentityType.FakePlayer)
        .map(({ participant, score }) => [participant.displayName, score]));
    });
    const values = scores.map(values => values.get(`gf${type}`) ?? 0);
    valuesByType.set(type, values);
    return values;
  };
}

/** @param {number} value */
function clampScore(value) {
  return Math.max(-2147483648, Math.min(2147483647, value));
}

/** @param {Player} player @param {number} type @param {number} peers @param {number} online
 * @param {(type: number) => number[]} readBonuses
 */
export function syncTechnique(player, type, peers, online, readBonuses) {
  const technique = techniques.get(type);
  const managed = player.hasTag(MANAGED_TAG);
  if (!technique && !managed) return;
  if (technique && !managed) player.addTag(MANAGED_TAG);

  // 原有校准先重算境界和奇物，再由脚本套用新的功法加成。
  if (player.hasTag("属性校准") || player.hasTag("tp")) return;
  const active = player.hasTag("gf") ? undefined : technique;
  const bonuses = active ? readBonuses(type) : [];
  const treasure = active?.treasureBonus;
  const multiplier = treasure && score(player, "tdqw") === treasure.type ? treasure.multiplier : 1;
  for (const [index, attribute] of ATTRIBUTES.entries()) {
    const applied = `${attribute}gf`;
    const oldBonus = score(player, applied);
    const divisor = active?.baseDivisors[attribute];
    let base = divisor ? clampScore(score(player, attribute) - oldBonus) : undefined;
    const fromBase = divisor ? Math.floor(base / divisor) : 0;
    const onlineScale = active?.scaleWithOnline.has(attribute) ? online : 1;
    const bonus = clampScore(Math.floor(((bonuses[index] ?? 0) + fromBase) * onlineScale * multiplier / peers));
    if (bonus === oldBonus) continue;
    base ??= clampScore(score(player, attribute) - oldBonus);
    const total = clampScore(base + bonus);
    setScore(player, attribute, total);
    setScore(player, applied, total - base);
  }
  if (!technique) player.removeTag(MANAGED_TAG);
  if (player.hasTag("法不可同修")) player.removeTag("法不可同修");
}
