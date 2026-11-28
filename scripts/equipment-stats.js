import { ScoreboardIdentityType, world } from "@minecraft/server";

const attributes = /** @type {const} */ ({
  attack: ["wqatk", "defaultAttack", "装备攻击力"],
  defense: ["wqfy", "defaultDefense", "装备防御力"],
  health: ["wqhp", "defaultHealth", "装备血量上限"],
  mana: ["wqll", "defaultMana", "装备蓝量上限"],
  lifeSteal: ["wqxx", "defaultLifeSteal", "装备吸血率"],
  criticalChance: ["wqbj", "defaultCriticalChance", "装备暴击率"],
  criticalDamage: ["wqbs", "defaultCriticalDamage", "装备暴击加成"],
  criticalResistance: ["wqmb", "defaultCriticalResistance", "装备免暴率"],
  evasion: ["wqsb", "defaultEvasion", "装备闪避率"],
  accuracy: ["wqmz", "defaultAccuracy", "装备命中率"],
  criticalDamageReduction: ["wqbsjm", "defaultCriticalDamageReduction", "装备爆伤减免"],
});

/** @typedef {keyof typeof attributes} EquipmentAttribute */
/** @typedef {Partial<Record<(typeof attributes)[EquipmentAttribute][1], number>>} EquipmentDefaults */
/** @typedef {(keys: readonly string[], attribute: EquipmentAttribute) => number} EquipmentScoreReader */

export function initializeEquipmentScores() {
  for (const [id, , name] of Object.values(attributes)) {
    if (!world.scoreboard.getObjective(id)) world.scoreboard.addObjective(id, name);
  }
  for (const [id, name] of [["mb", "免暴率"], ["bsjm", "爆伤减免"], ["xxxx", "最终吸血率"], ["mbmb", "最终免暴率"], ["bsjmbsjm", "最终爆伤减免"]]) {
    if (!world.scoreboard.getObjective(id)) world.scoreboard.addObjective(id, name);
  }
}

/** @param {EquipmentDefaults} definition @returns {EquipmentDefaults} */
export function equipmentDefaults(definition) {
  /** @type {EquipmentDefaults} */
  const defaults = {};
  for (const [, field, name] of Object.values(attributes)) {
    const value = definition[field];
    if (value === undefined) continue;
    if (!Number.isInteger(value) || value < -2147483648 || value > 2147483647) {
      throw new Error(`${name}的初始值需要是有效的计分板整数。`);
    }
    defaults[field] = value;
  }
  return defaults;
}

/** @param {import("@minecraft/server").ScoreboardObjective} objective @param {string} key */
function readEquipmentScore(objective, key) {
  try {
    return objective.getScore(key);
  } catch (error) {
    // 1.21.130 会在计分位尚未创建时抛错。
    if (typeof error?.message === "string" && error.message.startsWith("Failed to resolve identity for ")) return undefined;
    throw error;
  }
}

/** @param {string} key @param {EquipmentDefaults} defaults */
export function seedEquipmentScores(key, defaults) {
  for (const [id, field] of Object.values(attributes)) {
    const value = defaults[field];
    if (value === undefined) continue;
    const objective = world.scoreboard.getObjective(id);
    if (objective && readEquipmentScore(objective, key) === undefined) objective.setScore(key, value);
  }
}

/** @param {EquipmentAttribute} attribute */
function readEquipmentScores(attribute) {
  const objective = world.scoreboard.getObjective(attributes[attribute][0]);
  /** @type {Map<string, number>} */
  const scores = new Map();
  if (objective) {
    for (const { participant, score } of objective.getScores()) {
      if (participant.type === ScoreboardIdentityType.FakePlayer) scores.set(participant.displayName, score);
    }
  }
  return scores;
}

/** @type {EquipmentScoreReader} */
export function equipmentScore(keys, attribute) {
  if (!keys.length) return 0;
  const scores = readEquipmentScores(attribute);
  return keys.reduce((total, key) => total + (scores.get(key) ?? 0), 0);
}

/** @returns {EquipmentScoreReader} */
export function createEquipmentScoreReader() {
  /** @type {Map<EquipmentAttribute, Map<string, number>>} */
  const attributesRead = new Map();
  return (keys, attribute) => {
    if (!keys.length) return 0;
    let scores = attributesRead.get(attribute);
    if (!scores) {
      scores = readEquipmentScores(attribute);
      attributesRead.set(attribute, scores);
    }
    return keys.reduce((total, key) => total + (scores.get(key) ?? 0), 0);
  };
}
