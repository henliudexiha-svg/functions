/**
 * 统一属性 Schema（单一数据源）。
 * 所有系统（境界、奇物、功法、装备、Buff、面板、编辑器、计分板镜像）均从此表读取定义。
 *
 * @typedef {{
 *   id: string,
 *   label: string,
 *   color: string,
 *   unit: "" | "%",
 *   mirrorFinal?: string,
 *   mirrorBase?: string,
 *   legacyKey: string,
 *   equipmentField?: boolean,
 *   notifyChange?: boolean,
 *   min?: number,
 * }} AttributeSchema
 */

/** @type {readonly AttributeSchema[]} */
export const ATTRIBUTE_SCHEMAS = Object.freeze([
  { id: "maxHealth", label: "生命上限", color: "§c", unit: "", legacyKey: "hp2", mirrorBase: "hp2", mirrorFinal: "hp2hp2", equipmentField: true, notifyChange: true, min: 1 },
  { id: "maxMana", label: "灵力上限", color: "§9", unit: "", legacyKey: "ll2", mirrorBase: "ll2", mirrorFinal: "ll2ll2", equipmentField: true, notifyChange: true, min: 0 },
  { id: "attack", label: "攻击力", color: "§4", unit: "", legacyKey: "atk", mirrorBase: "atk", mirrorFinal: "atkatk", equipmentField: true, notifyChange: true, min: 0 },
  { id: "defense", label: "防御力", color: "§f", unit: "", legacyKey: "fy", mirrorBase: "fy", mirrorFinal: "fyfy", equipmentField: true, notifyChange: true, min: 0 },
  { id: "healthRegen", label: "回血", color: "§c", unit: "", legacyKey: "hx", mirrorBase: "hx", mirrorFinal: "hxhx", notifyChange: true, min: 0 },
  { id: "manaRegen", label: "回灵", color: "§5", unit: "", legacyKey: "hl", mirrorBase: "hl", mirrorFinal: "hlhl", notifyChange: true, min: 0 },
  { id: "lifeSteal", label: "吸血率", color: "§4", unit: "%", legacyKey: "xx", mirrorBase: "xx", mirrorFinal: "xxxx", equipmentField: true, min: 0 },
  { id: "criticalChance", label: "暴击率", color: "§6", unit: "%", legacyKey: "bj", mirrorBase: "bj", mirrorFinal: "bjbj", equipmentField: true, notifyChange: true, min: 0 },
  { id: "criticalDamage", label: "暴击加成", color: "§3", unit: "%", legacyKey: "bs", mirrorBase: "bs", mirrorFinal: "bsbs", equipmentField: true, notifyChange: true, min: 0 },
  { id: "criticalResistance", label: "免暴率", color: "§4", unit: "%", legacyKey: "mb", mirrorBase: "mb", mirrorFinal: "mbmb", equipmentField: true, min: 0 },
  { id: "criticalDamageReduction", label: "爆伤减免", color: "§4", unit: "%", legacyKey: "bsjm", mirrorBase: "bsjm", mirrorFinal: "bsjmbsjm", equipmentField: true, min: 0 },
  { id: "evasion", label: "闪避率", color: "§e", unit: "%", legacyKey: "sb", mirrorBase: "sb", mirrorFinal: "sbsb", equipmentField: true, notifyChange: true, min: 0 },
  { id: "accuracy", label: "命中率", color: "§4", unit: "%", legacyKey: "mz", mirrorBase: "mz", mirrorFinal: "mzmz", equipmentField: true, min: 0 },
  { id: "trueDamage", label: "真伤", color: "§f", unit: "", legacyKey: "zs", mirrorBase: "zs", mirrorFinal: "zszs", notifyChange: true, min: 0 },
  { id: "mitigation", label: "减伤率", color: "§b", unit: "%", legacyKey: "atkjm", mirrorBase: "atkjm", min: 0 },
  { id: "luck", label: "幸运", color: "§a", unit: "", legacyKey: "xy", mirrorBase: "xy", min: 0 },
]);

/** @type {Map<string, AttributeSchema>} */
export const ATTRIBUTE_BY_ID = new Map(ATTRIBUTE_SCHEMAS.map((a) => [a.id, a]));
/** @type {Map<string, AttributeSchema>} */
export const ATTRIBUTE_BY_LEGACY = new Map(ATTRIBUTE_SCHEMAS.map((a) => [a.legacyKey, a]));
export const EQUIPMENT_ATTRIBUTES = Object.freeze(ATTRIBUTE_SCHEMAS.filter((a) => a.equipmentField));
export const MOB_ATTRIBUTES = /** @type {const} */ ([
  { key: "maxHealth", label: "最大生命", min: 1 },
  { key: "attack", label: "攻击", min: 0 },
  { key: "defense", label: "防御", min: 0 },
  { key: "healthRegen", label: "每秒回血", min: 0 },
]);

export const MOB_COMBAT_PROPERTIES = /** @type {const} */ ({
  accuracy: "gold:mob_accuracy",
  criticalChance: "gold:mob_critical_chance",
  criticalDamage: "gold:mob_critical_damage",
  trueDamage: "gold:mob_true_damage",
  lifeSteal: "gold:mob_life_steal",
  evasion: "gold:mob_evasion",
  criticalResistance: "gold:mob_critical_resistance",
  criticalDamageReduction: "gold:mob_critical_damage_reduction",
  mitigation: "gold:mob_mitigation",
  shield: "gold:mob_shield",
});

/** @typedef {keyof typeof MOB_COMBAT_PROPERTIES} MobCombatAttribute */

export const MOB_COMBAT_ATTRIBUTES = (/** @type {MobCombatAttribute[]} */ (Object.keys(MOB_COMBAT_PROPERTIES)))
  .map((key) => {
    const schema = ATTRIBUTE_BY_ID.get(key);
    return { key, label: schema?.label ?? "初始护盾", unit: schema?.unit ?? "", min: schema?.min ?? 0 };
  });

/**
 * 将旧版简写属性对象（如 { hp2: 350, hx: 2 }）标准化为统一属性键对象。
 * 同时兼容已经使用标准键的对象。
 * @param {Record<string, number> | undefined} raw
 * @returns {Record<string, number>}
 */
export function normalizeAttributes(raw) {
  /** @type {Record<string, number>} */
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    const schema = ATTRIBUTE_BY_ID.get(key) ?? ATTRIBUTE_BY_LEGACY.get(key);
    if (!schema) continue;
    out[schema.id] = (out[schema.id] ?? 0) + Math.trunc(value);
  }
  return out;
}

/** 创建全 0 属性袋。 */
export function createEmptyStatBag() {
  /** @type {Record<string, number>} */
  const bag = {};
  for (const schema of ATTRIBUTE_SCHEMAS) bag[schema.id] = 0;
  return bag;
}
