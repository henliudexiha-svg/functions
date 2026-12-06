import { ItemTypes, world } from "@minecraft/server";
import { DataRegistry } from "../core/registry.js";
import { readJsonProperty, writeJsonProperty } from "../core/storage.js";
import { MOB_ATTRIBUTES, MOB_COMBAT_ATTRIBUTES, MOB_COMBAT_PROPERTIES } from "../data/attributes.js";
import { MAX_DROP_AMOUNT, spawnItemStacks } from "./item-drops.js";

/**
 * @typedef {{ item: string, chance: number, min: number, max: number }} MobItemDrop
 * @typedef {import("../data/attributes.js").MobCombatAttribute} MobCombatAttribute
 * @typedef {Record<MobCombatAttribute, number>} MobCombatStats
 * @typedef {{ name: string, maxHealth: number, attack: number, defense: number,
 *   healthRegen: number, combat: MobCombatStats, itemDrops: MobItemDrop[] }} MobDefinition
 */
const MOB_DEFINITIONS_KEY = "gold:mob_definitions_v1";
const savedMobs = new Map();

export const MOB_CONFIGURED_TAG = "gold:mob_configured";
export const LEGACY_MOB_READY_TAG = "gold:mob_ready";

/** @param {any} raw @returns {MobDefinition} */
function validateMob(raw) {
  const { name, itemDrops, combat = {} } = raw;
  if (typeof name !== "string" || !name.trim() || name.length > 255) {
    throw new Error("怪物名称需为 1–255 个字符。");
  }
  for (const { key, label, min } of MOB_ATTRIBUTES) {
    const value = raw[key];
    if (!Number.isInteger(value) || value < min || value > 2147483647) {
      throw new Error(`${label}必须是大于等于 ${min} 的有效整数。`);
    }
  }
  if (!combat || typeof combat !== "object" || Array.isArray(combat)) {
    throw new Error("怪物战斗属性格式无效。");
  }
  const combatStats = /** @type {MobCombatStats} */ (Object.fromEntries(MOB_COMBAT_ATTRIBUTES.map(({ key, label, min }) => {
    const value = combat[key] ?? 0;
    if (!Number.isInteger(value) || value < min || value > 2147483647) {
      throw new Error(`${label}必须是大于等于 ${min} 的有效整数。`);
    }
    return [key, value];
  })));
  return {
    name,
    maxHealth: raw.maxHealth,
    attack: raw.attack,
    defense: raw.defense,
    healthRegen: raw.healthRegen,
    combat: combatStats,
    itemDrops: itemDrops === undefined ? [] : validateDrops(itemDrops),
  };
}

/** @param {unknown} raw @returns {MobItemDrop[]} */
function validateDrops(raw) {
  if (!Array.isArray(raw)) throw new Error("物品掉落表格式无效。");
  return raw.map((entry) => {
    const { item, chance, min, max } = entry ?? {};
    if (typeof item !== "string" || !/^[a-z0-9_.-]+:[a-z0-9_./-]+$/u.test(item)) {
      throw new Error("请填写带命名空间的掉落物 ID。");
    }
    if (!Number.isFinite(chance) || chance < 0 || chance > 100 || Number(chance.toFixed(2)) !== chance) {
      throw new Error("掉落概率必须在 0–100% 之间，最多两位小数。");
    }
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || min > max || max > MAX_DROP_AMOUNT) {
      throw new Error(`数量必须在 1–${MAX_DROP_AMOUNT} 之间，且最小数量不能大于最大数量。`);
    }
    return { item, chance, min, max };
  });
}

/** @type {DataRegistry<string, MobDefinition>} */
export const mobRegistry = new DataRegistry("Mob", validateMob);

/** @param {import("@minecraft/server").Entity} entity @param {string} key */
export function readMobStat(entity, key) {
  if (!mobRegistry.has(entity.nameTag)) return undefined;
  const value = entity.getDynamicProperty(key);
  return typeof value === "number" ? value : undefined;
}

/** @param {import("@minecraft/server").Entity} entity @param {MobCombatAttribute} key */
export function readMobCombatStat(entity, key) {
  return readMobStat(entity, MOB_COMBAT_PROPERTIES[key]) ?? 0;
}

export function loadMobSpecs() {
  const saved = readJsonProperty(world, MOB_DEFINITIONS_KEY, []);
  if (!Array.isArray(saved)) return;
  for (const entry of saved) {
    if (typeof entry?.name !== "string") continue;
    try {
      if (entry.deleted === true) {
        mobRegistry.delete(entry.name);
        savedMobs.set(entry.name, entry);
      } else {
        const spec = mobRegistry.register(entry.name, entry);
        savedMobs.set(spec.name, spec);
      }
    } catch (error) {
      console.warn(`[Gold Mob] 加载 ${entry.name} 失败: ${error}`);
    }
  }
}

/** @param {{ name: string, deleted: true } | MobDefinition} record */
function persistMob(record) {
  const next = new Map(savedMobs);
  next.set(record.name, record);
  writeJsonProperty(world, MOB_DEFINITIONS_KEY, [...next.values()]);
  savedMobs.set(record.name, record);
}

/** @param {any} raw */
export function saveMobSpec(raw) {
  const spec = validateMob(raw);
  for (const drop of spec.itemDrops) {
    if (!ItemTypes.get(drop.item)) throw new Error(`世界里没有物品 ${drop.item}。`);
  }
  persistMob(spec);
  return mobRegistry.register(spec.name, spec);
}

/** @param {string} name */
export function deleteMobSpec(name) {
  if (!mobRegistry.has(name)) throw new Error("找不到该怪物定义。");
  persistMob({ name, deleted: true });
  mobRegistry.delete(name);
}

/** @param {import("@minecraft/server").Entity} entity */
export function dropMobLoot(entity) {
  const spec = mobRegistry.get(entity.nameTag);
  if (!spec?.itemDrops.length) return;

  const { x, y, z } = entity.location;
  const location = { x, y: y + 0.5, z };
  const dimension = entity.dimension;

  for (const drop of spec.itemDrops) {
    if (Math.floor(Math.random() * 10000) >= Math.round(drop.chance * 100)) continue;
    try {
      const type = ItemTypes.get(drop.item);
      if (!type) throw new Error(`世界里没有物品 ${drop.item}。`);
      const amount = drop.min + Math.floor(Math.random() * (drop.max - drop.min + 1));
      spawnItemStacks(dimension, location, type, amount);
    } catch (error) {
      console.warn(`[Gold Mob] ${spec.name} 掉落 ${drop.item} 失败: ${error}`);
    }
  }
}
