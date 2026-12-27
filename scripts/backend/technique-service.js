import { ItemStack, ItemTypes, system, world } from "@minecraft/server";
import { eventBus } from "../core/event-bus.js";
import { DataRegistry } from "../core/registry.js";
import { readJsonProperty, writeJsonProperty } from "../core/storage.js";
import { ATTRIBUTE_BY_ID, ATTRIBUTE_BY_LEGACY, normalizeAttributes } from "../data/attributes.js";
import { readQuality } from "./item-quality.js";
import { getProfile, saveProfile } from "./player-state.js";

/**
 * 功法后端服务（纯数据驱动，支持物品组件 gold:technique 与 DynamicProperty 动态注册/覆写）。
 *
 * @typedef {{
 *   type: number,
 *   name: string,
 *   tier: string,
 *   rarity?: string,
 *   description?: string[],
 *   duration: number,
 *   manaCost: number,
 *   minRealm: number,
 *   attributes: Record<string, number>,
 *   baseDivisors: Record<string, number>,
 *   scaleWithOnline: Set<string>,
 *   treasureBonus?: { type: number, multiplier: number },
 * }} TechniqueSpec
 */

const TECHNIQUE_COMPONENT = "gold:technique";
const TECHNIQUE_DP_PREFIX = "gold:technique_v2/";

/** @param {unknown} value @param {string} field @param {number} min */
function requireInt(value, field, min) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > 2147483647) {
    throw new Error(`${field} 需要填写范围内的整数。`);
  }
  return value;
}

/** @param {unknown} params @returns {TechniqueSpec} */
function validateTechnique(params) {
  if (!params || typeof params !== "object" || Array.isArray(params)) {
    throw new Error("功法组件参数需要是对象。");
  }
  const {
    type, name, rarity, description, tier = "§2练气", duration, manaCost, minRealm = 1,
    attributes = {}, scaleWithOnline = [], treasureBonus, baseDivisors = {},
  } = /** @type {Record<string, any>} */ (params);

  const id = requireInt(type, "type", 1);
  if (typeof name !== "string" || !name.trim() || typeof tier !== "string" || !tier.trim()) {
    throw new Error("name 和 tier 不能为空。");
  }

  /** @type {Set<string>} */
  const scaleSet = new Set();
  if (!Array.isArray(scaleWithOnline)) throw new Error("scaleWithOnline 必须是数组。");
  for (const attr of scaleWithOnline) {
    const schema = ATTRIBUTE_BY_ID.get(attr) ?? ATTRIBUTE_BY_LEGACY.get(attr);
    if (!schema) throw new Error(`未知功法属性 ${attr}。`);
    scaleSet.add(schema.id);
  }

  let treasure;
  if (treasureBonus !== undefined) {
    if (!treasureBonus || typeof treasureBonus !== "object") throw new Error("treasureBonus 格式无效。");
    treasure = {
      type: requireInt(treasureBonus.type, "treasureBonus.type", 1),
      multiplier: requireInt(treasureBonus.multiplier, "treasureBonus.multiplier", 1),
    };
  }

  return {
    type: id,
    name: name.trim(),
    tier: tier.trim(),
    rarity: typeof rarity === "string" ? rarity : undefined,
    description: Array.isArray(description) ? description.filter(s => typeof s === "string") : undefined,
    duration: requireInt(duration, "duration", 1),
    manaCost: requireInt(manaCost, "manaCost", 0),
    minRealm: requireInt(minRealm, "minRealm", 1),
    attributes: normalizeAttributes(attributes),
    baseDivisors: normalizeAttributes(baseDivisors),
    scaleWithOnline: scaleSet,
    treasureBonus: treasure,
  };
}

/** @type {DataRegistry<number, TechniqueSpec>} */
export const techniqueRegistry = new DataRegistry("Technique", validateTechnique);
/** @type {Map<string, TechniqueSpec>} */
const bookByItemId = new Map();
/** @type {Map<string, TechniqueSpec>} */
const defaultBooks = new Map();
/** @type {Map<number, string>} */
const itemByTechniqueType = new Map();

/** @param {number} type @param {import("./player-state.js").PlayerProfile["techniqueItem"]} [item] */
export function getTechnique(type, item) {
  const spec = techniqueRegistry.get(type);
  return spec && item?.type === type ? { ...spec, ...item } : spec;
}

/** @param {string} itemId */
export function getTechniqueByItem(itemId) {
  return bookByItemId.get(itemId);
}

export function listTechniqueBooks() {
  return Array.from(bookByItemId.entries());
}

/** @param {string} itemId */
export function getDefaultTechniqueByItem(itemId) {
  return defaultBooks.get(itemId);
}

/** @param {string} itemId @param {number} type */
function assertTechniqueTypeAvailable(itemId, type) {
  const owner = itemByTechniqueType.get(type);
  if (owner && owner !== itemId) throw new Error(`功法编号 ${type} 已分配给 ${owner}。`);
}

/** @param {string} itemId @param {number[]} types */
function removeTechniqueBook(itemId, types) {
  bookByItemId.delete(itemId);
  for (const type of types) {
    itemByTechniqueType.set(type, itemId);
    techniqueRegistry.delete(type);
  }
}

/** @param {string} itemId */
export function deleteTechniqueSpec(itemId) {
  if (!bookByItemId.has(itemId)) throw new Error("找不到该功法定义。");
  const types = [...itemByTechniqueType].filter(([, owner]) => owner === itemId).map(([type]) => type);
  writeJsonProperty(world, TECHNIQUE_DP_PREFIX + itemId.replace(":", "/"), { item: itemId, deleted: true, types });
  removeTechniqueBook(itemId, types);
}

/**
 * 动态注册或覆写一本功法书，并持久化到 DynamicProperty（唯一真值）。
 * @param {string} itemId
 * @param {Record<string, any>} raw
 */
export function saveTechniqueSpec(itemId, raw) {
  if (!ItemTypes.get(itemId)) throw new Error(`世界里没有物品 ${itemId}。`);
  const payload = {
    ...raw,
    scaleWithOnline: raw.scaleWithOnline instanceof Set ? Array.from(raw.scaleWithOnline) : (raw.scaleWithOnline ?? []),
  };
  const spec = validateTechnique(payload);
  assertTechniqueTypeAvailable(itemId, spec.type);
  const reservedTypes = [...itemByTechniqueType].filter(([type, owner]) => owner === itemId && type !== spec.type)
    .map(([type]) => type);
  writeJsonProperty(world, TECHNIQUE_DP_PREFIX + itemId.replace(":", "/"), {
    ...spec,
    item: itemId,
    scaleWithOnline: Array.from(spec.scaleWithOnline),
    reservedTypes,
  });
  const stored = techniqueRegistry.register(spec.type, payload, { allowOverrideBuiltIn: true });
  itemByTechniqueType.set(stored.type, itemId);
  bookByItemId.set(itemId, stored);
  return stored;
}

/** @param {number} type */
export function formatTechniqueLabel(type) {
  const tech = getTechnique(type);
  return tech ? `【${tech.tier.startsWith("§e") ? "§e" : "§b"}${tech.name}§r】` : "";
}

/** 注册自定义组件声明并扫描所有功法书物品 + 加载 DynamicProperty 覆写 */
export function initTechniqueService() {
  system.beforeEvents.startup.subscribe(({ itemComponentRegistry }) => {
    itemComponentRegistry.registerCustomComponent(TECHNIQUE_COMPONENT, {});
  });

  world.afterEvents.worldLoad.subscribe(() => {
    // 1. 扫描物品组件声明的功法书
    for (const itemType of ItemTypes.getAll()) {
      if (itemType.id.startsWith("minecraft:")) continue;
      try {
        const component = new ItemStack(itemType).getComponent(TECHNIQUE_COMPONENT);
        if (!component) continue;
        const params = /** @type {any} */ (component.customComponentParameters.params);
        const type = requireInt(params?.type, "type", 1);
        assertTechniqueTypeAvailable(itemType.id, type);
        const spec = techniqueRegistry.registerBuiltIn(type, params);
        itemByTechniqueType.set(type, itemType.id);
        bookByItemId.set(itemType.id, spec);
        defaultBooks.set(itemType.id, spec);
      } catch (error) {
        console.warn(`[Gold Technique] 物品 ${itemType.id} 功法加载失败: ${error}`);
      }
    }

    // 2. 加载 DynamicProperty 中通过 /gold:buggf 保存或覆写的功法配置
    for (const key of world.getDynamicPropertyIds()) {
      if (!key.startsWith(TECHNIQUE_DP_PREFIX)) continue;
      const saved = readJsonProperty(world, key, null);
      if (!saved || typeof saved.item !== "string") continue;
      try {
        if (saved.deleted === true) {
          const types = saved.types.map((/** @type {unknown} */ type) => requireInt(type, "type", 1));
          types.forEach((/** @type {number} */ type) => assertTechniqueTypeAvailable(saved.item, type));
          removeTechniqueBook(saved.item, types);
          continue;
        }
        const reservedTypes = (saved.reservedTypes ?? []).map((/** @type {unknown} */ type) => requireInt(type, "type", 1));
        [saved.type, ...reservedTypes].forEach((/** @type {number} */ type) => assertTechniqueTypeAvailable(saved.item, type));
        const spec = techniqueRegistry.register(saved.type, saved, { allowOverrideBuiltIn: true });
        for (const type of reservedTypes) itemByTechniqueType.set(type, saved.item);
        itemByTechniqueType.set(spec.type, saved.item);
        bookByItemId.set(saved.item, spec);
      } catch (error) {
        console.warn(`[Gold Technique] 动态配置 ${key} 加载失败: ${error}`);
      }
    }
  });

  // 右键使用功法书即可直接开始领悟（无需低头命令轮询）
  world.afterEvents.itemUse.subscribe(({ source: player, itemStack }) => {
    if (!itemStack || !bookByItemId.has(itemStack.typeId)) return;
    startLearningTechnique(player);
  });
}

/**
 * 尝试学习手持功法书。
 * @param {import("@minecraft/server").Player} player
 */
export function startLearningTechnique(player) {
  const profile = getProfile(player);
  if (profile.learningTechnique || profile.technique !== 0) {
    eventBus.emit("ui:notice", { player, text: "§c你已修习功法，如需更换请先在菜单中散功。" });
    return false;
  }
  const inventory = player.getComponent("minecraft:inventory")?.container;
  const slot = player.selectedSlotIndex;
  const item = inventory?.getItem(slot);
  let spec = item && bookByItemId.get(item.typeId);
  if (!spec) return false;
  if (profile.realm < spec.minRealm) {
    eventBus.emit("ui:notice", { player, text: "§c境界不足，无法领悟此功法。" });
    return false;
  }

  let custom;
  try {
    custom = readQuality(item)?.techniqueItem;
  } catch {
    eventBus.emit("ui:notice", { player, text: "§e功法属性记录无效，按基础功法学习。" });
  }
  profile.techniqueItem = custom?.type === spec.type ? custom : undefined;
  if (profile.techniqueItem) spec = { ...spec, ...profile.techniqueItem };
  profile.technique = spec.type;
  profile.techniqueRemaining = spec.duration;
  profile.learningTechnique = true;
  if (item.amount <= 1) inventory.setItem(slot);
  else {
    item.amount -= 1;
    inventory.setItem(slot, item);
  }
  saveProfile(player, profile);
  eventBus.emit("technique:learningStarted", { player, technique: spec });
  return true;
}

/**
 * 每秒推进功法领悟进度。
 * @param {import("@minecraft/server").Player} player
 */
export function tickTechniqueLearning(player) {
  const profile = getProfile(player);
  // 命令方块可直接设置 gf 和 gftime，保留倒计时归零时的领悟结算。
  if (!profile.learningTechnique) {
    if (profile.techniqueRemaining <= 0) return;
    profile.learningTechnique = true;
  }
  const spec = getTechnique(profile.technique, profile.techniqueItem);
  if (!spec) {
    profile.learningTechnique = false;
    profile.techniqueRemaining = 0;
    saveProfile(player, profile);
    return;
  }

  // 领悟期间施加减速与虚弱限制
  player.addEffect("minecraft:slowness", 40, { amplifier: 4, showParticles: false });
  player.addEffect("minecraft:weakness", 40, { amplifier: 32, showParticles: false });

  if (profile.techniqueRemaining <= 0) {
    profile.learningTechnique = false;
    saveProfile(player, profile);
    eventBus.emit("technique:learned", { player, technique: spec });
    return;
  }

  if (profile.mana < spec.manaCost) return;
  profile.mana -= spec.manaCost;
  profile.techniqueRemaining -= 1;
  if (profile.techniqueRemaining <= 0) {
    profile.learningTechnique = false;
    eventBus.emit("technique:learned", { player, technique: spec });
  }
  saveProfile(player, profile);
}

/**
 * 散去当前功法。
 * @param {import("@minecraft/server").Player} player
 */
export function abandonTechnique(player) {
  const profile = getProfile(player);
  if (profile.technique === 0) {
    eventBus.emit("ui:notice", { player, text: "§7你当前尚未修习任何功法。" });
    return false;
  }
  const prev = getTechnique(profile.technique, profile.techniqueItem);
  profile.technique = 0;
  profile.techniqueItem = undefined;
  profile.techniqueRemaining = 0;
  profile.learningTechnique = false;
  saveProfile(player, profile);
  eventBus.emit("technique:abandoned", { player, technique: prev });
  return true;
}

/**
 * 统计当前在线玩家的同修分组。
 * @param {import("@minecraft/server").Player[]} players
 */
export function groupTechniquePeers(players) {
  /** @type {Map<number, import("@minecraft/server").Player[]>} */
  const groups = new Map();
  for (const player of players) {
    const tech = getProfile(player).technique;
    if (tech <= 0) continue;
    const list = groups.get(tech) ?? [];
    list.push(player);
    groups.set(tech, list);
  }
  return groups;
}
