import { equipmentStats } from "./equipment-quality.js";
import { qualityCode } from "./item-quality.js";
import {
  EntityTypes, EquipmentSlot, GameMode, ItemLockMode, ItemStack, ItemTypes,
  PlayerInventoryType, system, world,
} from "@minecraft/server";
import { DataRegistry } from "../core/registry.js";
import { readJsonProperty, writeJsonProperty } from "../core/storage.js";
import { normalizeAttributes } from "../data/attributes.js";
import {
  buildBuiltInArmors, buildBuiltInWeapons, EMPTY_WEAPON, FISHING_ROD,
  SKILL_TEMPLATES, TRIDENT,
} from "../data/equipment.js";

/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").ItemStack} Stack */
/** @typedef {import("@minecraft/server").Container} Container */
/** @typedef {import("../data/equipment.js").WeaponSpec} WeaponSpec */
/** @typedef {import("../data/equipment.js").ArmorSpec} ArmorSpec */

export const DISPLAY_SLOT = 0;
export const WEAPON_SLOT = 9;
export const TRIAL_ITEM = "minecraft:ender_pearl";
const BARRIER = "minecraft:barrier";
const IDENTIFIER = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/;

const WEAPON_DP_PREFIX = "gold:weapon_v2/";
const ARMOR_DP_PREFIX = "gold:armor_v2/";
const WEAPON_COMPONENT = "gold:weapon";
const ARMOR_COMPONENT = "gold:armor";

const DISPLAY_PROPERTY = "gold:weapon_display";
const DISPLAY_SOURCE = "gold:ranged_source";
const RANGED_DISPLAY = "gold:ranged_display";
const MELEE_DAMAGE_OFFSET = "gold:melee_damage_offset";

const ARMOR_SLOTS = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet];
const RESERVED_SLOTS = new Set([8, WEAPON_SLOT, 35]);

/** @type {Set<string>} */
const legacyDisplayTypes = new Set();
let nextDisplaySource = 0;

/** @type {Map<string, { display: Stack, source?: Stack }>} */
const brokenMeleeDisplays = new Map();
/** @type {Map<string, { display: Stack, tick: number, confirmed?: boolean }>} */
const missingDisplays = new Map();
/** @type {Map<string, { display?: Stack, tick: number }>} */
const meleeWear = new Map();
/** @type {Map<string, { display: Stack, tick: number }>} */
const rangedLaunches = new Map();

function itemDetails(raw) {
  const kind = raw.kind?.replace(/§./g, "").trim() || undefined;
  const description = Array.isArray(raw.description) ? raw.description : (raw.description ?? "").split(/\n/);
  if (kind && (kind.length > 12 || /[\r\n]/.test(kind))) throw new Error("物品类型限 12 字");
  return { kind, rarity: raw.rarity, description: description.map(line => line.trim()).filter(Boolean) };
}

/** @param {any} raw @returns {WeaponSpec} */
function validateWeapon(raw) {
  if (!raw || typeof raw !== "object") throw new Error("需要提供武器定义。");
  const { item, type, name, skill, projectile, data } = raw;
  const cooldown = raw.cooldown ?? (projectile ? 0 : 10);
  const display = raw.display ?? (skill ? FISHING_ROD : item);
  if ([item, display, ...(projectile ? [projectile] : [])].some((id) => typeof id !== "string" || !IDENTIFIER.test(id))) {
    throw new Error("物品、展示品和投射物需要使用带命名空间的 ID。");
  }
  if (typeof name !== "string" || !name.trim() || name.length > 255) throw new Error("武器名称需为 1-255 个字符。");
  if (!Number.isInteger(type) || type < 1 || type > 2147483647) throw new Error("武器类型编号需为正整数。");
  if (!Number.isInteger(cooldown) || cooldown < 0) throw new Error("冷却需为非负整数 tick。");
  if (skill && !SKILL_TEMPLATES[skill]) throw new Error(`未知武器技能模板: ${skill}`);
  if (skill && (display !== FISHING_ROD || projectile)) throw new Error("技能武器须使用钓鱼竿展示品且不可同时指定投射物。");
  if (projectile && (display !== item || cooldown !== 0)) throw new Error("投射武器须使用原物品展示且冷却为 0。");

  const stats = normalizeAttributes(raw.stats ?? extractDefaultStats(raw));
  return { ...itemDetails(raw), item, type, name: name.trim(), cooldown, display, skill, projectile, data, stats, displayName: raw.displayName ?? name.trim() };
}

/** @param {any} raw @returns {ArmorSpec} */
function validateArmor(raw) {
  if (!raw || typeof raw !== "object") throw new Error("需要提供防具定义。");
  const { item, type, name } = raw;
  if (typeof item !== "string" || !IDENTIFIER.test(item)) throw new Error("防具物品 ID 格式无效。");
  if (typeof name !== "string" || !name.trim() || name.length > 255) throw new Error("防具名称需为 1-255 个字符。");
  const stats = normalizeAttributes(raw.stats ?? extractDefaultStats(raw));
  return { ...itemDetails(raw), item, type, name: name.trim(), stats };
}

/** 兼容旧版 defaultAttack / defaultDefense 等平铺字段 */
/** @param {Record<string, any>} raw */
function extractDefaultStats(raw) {
  /** @type {Record<string, number>} */
  const stats = {};
  const map = {
    defaultAttack: "attack", defaultDefense: "defense", defaultHealth: "maxHealth",
    defaultMana: "maxMana", defaultLifeSteal: "lifeSteal", defaultCriticalChance: "criticalChance",
    defaultCriticalDamage: "criticalDamage", defaultCriticalResistance: "criticalResistance",
    defaultEvasion: "evasion", defaultAccuracy: "accuracy", defaultCriticalDamageReduction: "criticalDamageReduction",
  };
  for (const [oldKey, newKey] of Object.entries(map)) {
    if (typeof raw[oldKey] === "number") stats[newKey] = raw[oldKey];
  }
  return stats;
}

/** @type {DataRegistry<string, WeaponSpec>} */
export const weaponRegistry = new DataRegistry("Weapon", validateWeapon);
/** @type {DataRegistry<string, ArmorSpec>} */
export const armorRegistry = new DataRegistry("Armor", validateArmor);

// 预装载内置武器与防具
for (const w of buildBuiltInWeapons()) {
  const registered = weaponRegistry.registerBuiltIn(w.item, w);
  if (!registered.projectile) legacyDisplayTypes.add(registered.display);
}
for (const a of buildBuiltInArmors()) {
  armorRegistry.registerBuiltIn(a.item, a);
}

/** @param {string} itemId */
export function getWeapon(itemId) {
  return weaponRegistry.get(itemId);
}

/** @param {string} itemId */
export function getArmor(itemId) {
  return armorRegistry.get(itemId);
}

/** @param {string} typeId */
export function isWeaponProjectile(typeId) {
  return weaponRegistry.values().some((weapon) => weapon.projectile === typeId);
}

/** @param {string} [typeId] */
export function nativeRangedWeapon(typeId) {
  const weapon = typeId ? getWeapon(typeId) : undefined;
  return weapon?.projectile ? weapon : undefined;
}

/**
 * 保存自定义或覆写武器配置到 DynamicProperty（唯一真值）。
 * @param {any} definition
 */
export function saveWeaponSpec(definition) {
  const spec = validateWeapon(definition);
  if (!ItemTypes.get(spec.item)) throw new Error(`世界里没有物品 ${spec.item}。`);
  if (!ItemTypes.get(spec.display)) throw new Error(`世界里没有展示品 ${spec.display}。`);
  if (spec.projectile && !EntityTypes.get(spec.projectile)) throw new Error(`世界里没有投射物 ${spec.projectile}。`);
  writeJsonProperty(world, WEAPON_DP_PREFIX + spec.item.replace(":", "/"), spec);
  return weaponRegistry.register(spec.item, spec, { allowOverrideBuiltIn: true });
}

/**
 * 保存自定义或覆写防具配置到 DynamicProperty（唯一真值）。
 * @param {any} definition
 */
export function saveArmorSpec(definition) {
  const spec = validateArmor(definition);
  if (!ItemTypes.get(spec.item)) throw new Error(`世界里没有物品 ${spec.item}。`);
  writeJsonProperty(world, ARMOR_DP_PREFIX + spec.item.replace(":", "/"), spec);
  return armorRegistry.register(spec.item, spec, { allowOverrideBuiltIn: true });
}

/** @param {string} item */
export function deleteWeaponSpec(item) {
  if (!weaponRegistry.has(item)) throw new Error("找不到该武器定义。");
  writeJsonProperty(world, WEAPON_DP_PREFIX + item.replace(":", "/"), { item, deleted: true });
  weaponRegistry.delete(item);
}

/** @param {string} item */
export function deleteArmorSpec(item) {
  if (!armorRegistry.has(item)) throw new Error("找不到该防具定义。");
  writeJsonProperty(world, ARMOR_DP_PREFIX + item.replace(":", "/"), { item, deleted: true });
  armorRegistry.delete(item);
}

/** 获取玩家当前装备的武器（位于背包 9 号槽） */
/** @param {Player} player */
export function equippedWeapon(player) {
  const inventory = player.getComponent("minecraft:inventory")?.container;
  const item = inventory?.getItem(WEAPON_SLOT);
  let weapon = item && getWeapon(item.typeId);
  if (item && weapon?.data !== undefined) {
    try {
      const res = player.runCommand(`testfor @s[hasitem={item=${item.typeId},data=${weapon.data},location=slot.inventory,slot=0}]`);
      if (!res.successCount) weapon = undefined;
    } catch {
      weapon = undefined;
    }
  }
  if (weapon && item) {
    const stats = equipmentStats(item, weapon.stats);
    if (stats !== weapon.stats) weapon = { ...weapon, stats };
  }
  return { inventory, item, weapon: weapon ?? EMPTY_WEAPON };
}

/**
 * 汇总玩家当前武器 + 防具的全部属性加成。
 * @param {Player} player
 * @param {WeaponSpec} [weapon]
 * @returns {Record<string, number>}
 */
export function aggregateEquipmentStats(player, weapon = equippedWeapon(player).weapon) {
  /** @type {Record<string, number>} */
  const total = {};
  const addStats = (/** @type {Record<string, number>} */ stats) => {
    for (const [k, v] of Object.entries(stats)) total[k] = (total[k] ?? 0) + v;
  };
  addStats(weapon.stats);
  const eq = player.getComponent("minecraft:equippable");
  for (const slot of ARMOR_SLOTS) {
    const stack = eq?.getEquipment(slot);
    const armor = stack ? getArmor(stack.typeId) : undefined;
    if (armor) addStats(equipmentStats(stack, armor.stats));
  }
  return total;
}

/** @param {Stack | undefined} item */
export function isRangedDisplay(item) {
  return item?.lockMode === ItemLockMode.slot && Boolean(nativeRangedWeapon(item.typeId))
    && (item.maxAmount > 1 ? item.keepOnDeath : typeof item.getDynamicProperty(RANGED_DISPLAY) === "string");
}

/** @param {Stack | undefined} display @param {Stack | undefined} source */
export function matchesRangedDisplay(display, source) {
  if (!display || !source || display.typeId !== source.typeId || !isRangedDisplay(display)) return false;
  if (display.maxAmount > 1) return true;
  const link = display.getDynamicProperty(DISPLAY_SOURCE);
  return typeof link === "string" && source.getDynamicProperty(DISPLAY_SOURCE) === link
    && source.getDynamicProperty(RANGED_DISPLAY) === undefined;
}

/** @param {Stack | undefined} display */
function meleeDamageOffset(display) {
  if (display?.lockMode !== ItemLockMode.slot || display.maxAmount !== 1) return undefined;
  const offset = display.getDynamicProperty(MELEE_DAMAGE_OFFSET);
  return typeof offset === "number" ? offset : undefined;
}

/** @param {Stack | undefined} display @param {Stack | undefined} source */
function matchesMeleeDisplay(display, source) {
  if (!display || source?.maxAmount !== 1 || meleeDamageOffset(display) === undefined) return false;
  const link = display.getDynamicProperty(DISPLAY_SOURCE);
  return typeof link === "string" && source.getDynamicProperty(DISPLAY_SOURCE) === link
    && meleeDamageOffset(source) === undefined;
}

/** @param {Stack} display @param {Stack | undefined} other */
function sameDisplay(display, other) {
  if (other?.lockMode !== ItemLockMode.slot || other.typeId !== display.typeId) return false;
  if (display.maxAmount > 1) return isRangedDisplay(other);
  const link = display.getDynamicProperty(DISPLAY_SOURCE);
  return typeof link === "string" && other.getDynamicProperty(DISPLAY_SOURCE) === link;
}

/** @param {Container} inventory @param {Stack} source */
function linkDisplaySource(inventory, source) {
  const existing = source.getDynamicProperty(DISPLAY_SOURCE);
  if (typeof existing === "string") return existing;
  const link = `${Date.now()}:${++nextDisplaySource}`;
  source.setDynamicProperty(DISPLAY_SOURCE, link);
  inventory.setItem(WEAPON_SLOT, source);
  return link;
}

/** @param {Container} inventory @param {Stack} source */
function createRangedDisplay(inventory, source) {
  if (source.maxAmount === 1) linkDisplaySource(inventory, source);
  const display = source.clone();
  display.amount = 1;
  if (source.maxAmount === 1) {
    display.setDynamicProperty(RANGED_DISPLAY, JSON.stringify({ lockMode: source.lockMode, keepOnDeath: source.keepOnDeath }));
  }
  return display;
}

/** @param {Container} inventory @param {Stack} display @param {(d: Stack, s: Stack | undefined) => boolean} [matcher] */
function sourceSlot(inventory, display, matcher = matchesRangedDisplay) {
  if (matcher(display, inventory.getItem(WEAPON_SLOT))) return WEAPON_SLOT;
  if (display.maxAmount === 1) {
    for (let slot = 1; slot < inventory.size; slot++) {
      if (slot !== WEAPON_SLOT && matcher(display, inventory.getItem(slot))) return slot;
    }
  }
  return undefined;
}

/** @param {Stack} display */
function restoreRangedItem(display) {
  const source = display.clone();
  const data = JSON.parse(String(source.getDynamicProperty(RANGED_DISPLAY)));
  source.lockMode = data.lockMode;
  source.keepOnDeath = data.keepOnDeath;
  source.setDynamicProperty(RANGED_DISPLAY);
  return source;
}

/** @param {Player} player @param {ReturnType<typeof equippedWeapon>} gear @param {boolean} trial @param {boolean} disarmed */
export function refreshDisplay(player, { inventory, item, weapon }, trial, disarmed) {
  if (!inventory) return;
  const eq = player.getComponent("minecraft:equippable");
  const helmet = eq?.getEquipment(EquipmentSlot.Head);
  if (eq && helmet?.typeId === "gold:tk" && helmet.lockMode === ItemLockMode.slot) {
    eq.setEquipment(EquipmentSlot.Head);
  }

  const type = trial ? TRIAL_ITEM : disarmed ? BARRIER : weapon.display;
  const name = trial || disarmed ? undefined : weapon.type === 0 ? weapon.name : item?.nameTag?.split("\n")[0] || weapon.displayName;
  const current = inventory.getItem(DISPLAY_SLOT);
  if (!current && missingDisplays.has(player.id)) return;
  const meleeOffset = meleeDamageOffset(current);
  const isDisplay = current?.lockMode === ItemLockMode.slot && (isRangedDisplay(current) || meleeOffset !== undefined
    || (current.keepOnDeath && (current.typeId === TRIAL_ITEM || current.typeId === BARRIER
      || legacyDisplayTypes.has(current.typeId) || player.getDynamicProperty(DISPLAY_PROPERTY) === current.typeId)));

  const equipNative = !trial && !disarmed && weapon.projectile !== undefined && item !== undefined;
  const melee = !trial && !disarmed && !weapon.projectile && !weapon.skill && weapon.type !== 0
    && item?.maxAmount === 1 ? item.getComponent("minecraft:durability") : undefined;

  const sourceQuality = !trial && !disarmed && weapon.type && item ? qualityCode(item) : undefined;
  const sameQuality = !current || qualityCode(current) === sourceQuality;
  if (equipNative && matchesRangedDisplay(current, item) && sameQuality) return;
  if (!equipNative && sameQuality && isDisplay && current.typeId === type && (current.nameTag || undefined) === (name || undefined)) {
    const durability = current.getComponent("minecraft:durability");
    if (melee && melee.maxDurability > 0 && durability && durability.maxDurability > 0 && current.maxAmount === 1) {
      if (matchesMeleeDisplay(current, item)) return;
    } else if (meleeOffset === undefined && (durability?.damage ?? 0) === 0) {
      return;
    }
  }

  const displayType = ItemTypes.get(type);
  if (!displayType) return;

  if (current && !isDisplay) {
    let freeSlot = 1;
    while (freeSlot < inventory.size && (RESERVED_SLOTS.has(freeSlot) || inventory.getItem(freeSlot))) freeSlot++;
    if (freeSlot === inventory.size) return;
    inventory.moveItem(DISPLAY_SLOT, freeSlot, inventory);
    if (inventory.getItem(DISPLAY_SLOT)) return;
  }

  const display = equipNative ? createRangedDisplay(inventory, item) : new ItemStack(displayType);
  const displayDur = melee && display.maxAmount === 1 ? display.getComponent("minecraft:durability") : undefined;
  if (item && melee && melee.maxDurability > 0 && displayDur && displayDur.maxDurability > 0) {
    displayDur.damage = Math.min(melee.damage, Math.max(0, displayDur.maxDurability - 1));
    display.setDynamicProperty(DISPLAY_SOURCE, linkDisplaySource(inventory, item));
    display.setDynamicProperty(MELEE_DAMAGE_OFFSET, melee.damage - displayDur.damage);
    const unbreaking = item.getComponent("minecraft:enchantable")?.getEnchantment("unbreaking");
    const enchantable = display.getComponent("minecraft:enchantable");
    if (unbreaking && enchantable?.canAddEnchantment(unbreaking)) enchantable.addEnchantment(unbreaking);
  }
  if (!equipNative && sourceQuality) display.setLore(item.getLore());
  display.lockMode = ItemLockMode.slot;
  display.keepOnDeath = true;
  if (!equipNative && name) display.nameTag = name;
  inventory.setItem(DISPLAY_SLOT, display);
  player.setDynamicProperty(DISPLAY_PROPERTY, type);
}

/** @param {Player} player @param {string} display @param {Stack} [source] */
export function isHoldingDisplay(player, display, source) {
  if (player.selectedSlotIndex !== DISPLAY_SLOT) return false;
  const item = player.getComponent("minecraft:inventory")?.container?.getItem(DISPLAY_SLOT);
  return item?.typeId === display && item.lockMode === ItemLockMode.slot
    && (meleeDamageOffset(item) === undefined || matchesMeleeDisplay(item, source));
}

/** @param {Player} player @param {string} display @param {Stack} [source] */
export function wasMeleeDisplayBroken(player, display, source) {
  if (player.selectedSlotIndex !== DISPLAY_SLOT) return false;
  const previous = brokenMeleeDisplays.get(player.id)?.display;
  return previous?.typeId === display && matchesMeleeDisplay(previous, source);
}

/** @param {Player} player */
export function brokenTridentSource(player) {
  if (player.selectedSlotIndex !== DISPLAY_SLOT) return undefined;
  const previous = brokenMeleeDisplays.get(player.id);
  return previous?.display.typeId === TRIDENT ? previous.source : undefined;
}

/** @param {Player} player */
export function syncMeleeDisplay(player) {
  const inventory = player.getComponent("minecraft:inventory")?.container;
  const display = inventory?.getItem(DISPLAY_SLOT);
  if (inventory && display && meleeDamageOffset(display) !== undefined) syncMeleeDamage(inventory, display);
}

/** @param {Container} inventory @param {Stack} display @param {boolean} [broke] */
function syncMeleeDamage(inventory, display, broke = false) {
  const offset = meleeDamageOffset(display);
  const durability = display.getComponent("minecraft:durability");
  if (offset === undefined || !durability) return;
  const slot = sourceSlot(inventory, display, matchesMeleeDisplay);
  if (slot === undefined) return;
  const source = inventory.getItem(slot);
  const original = source?.getComponent("minecraft:durability");
  if (!original) return;
  const damage = offset + (broke ? durability.maxDurability : durability.damage);
  if (damage >= original.maxDurability) inventory.setItem(slot);
  else if (damage > original.damage) {
    original.damage = damage;
    inventory.setItem(slot, source);
  }
}

/** @param {Player} player @param {Stack} replica */
export function syncRangedDisplayState(player, replica) {
  if (!player.isValid || replica.maxAmount > 1 || !isRangedDisplay(replica)) return;
  const inventory = player.getComponent("minecraft:inventory")?.container;
  if (!inventory) return;
  const current = inventory.getItem(DISPLAY_SLOT);
  const slot = sourceSlot(inventory, replica);
  if (slot !== undefined && current && matchesRangedDisplay(current, inventory.getItem(slot))) {
    inventory.setItem(slot, restoreRangedItem(current));
  }
}

/** @param {Player} player @param {Stack} display @param {number} tick */
export function confirmRangedLaunch(player, display, tick) {
  const inventory = player.isValid && player.getComponent("minecraft:inventory")?.container;
  if (!inventory) return;
  rangedLaunches.set(player.id, { display, tick });
  reconcileMissingDisplay(player, inventory);
}

/** @param {string} playerId @param {Stack} display @param {Stack} [source] */
function rememberBrokenDisplay(playerId, display, source) {
  const entry = { display, source };
  brokenMeleeDisplays.set(playerId, entry);
  system.runTimeout(() => {
    if (brokenMeleeDisplays.get(playerId) === entry) brokenMeleeDisplays.delete(playerId);
  }, 2);
}

/** @param {Player} player @param {Container} inventory */
function reconcileMissingDisplay(player, inventory) {
  const id = player.id;
  const missing = missingDisplays.get(id);
  if (!missing || missing.confirmed || player.getGameMode() === GameMode.Creative) return;
  const { display, tick } = missing;
  if (sameDisplay(display, inventory.getItem(DISPLAY_SLOT))) {
    missingDisplays.delete(id);
    return;
  }
  const ranged = isRangedDisplay(display);
  const trident = display.typeId === TRIDENT;
  const durability = display.getComponent("minecraft:durability");
  const remaining = durability ? durability.maxDurability - durability.damage : Infinity;
  const launch = rangedLaunches.get(id);
  const wear = meleeWear.get(id);
  const fired = ranged && launch && Math.abs(tick - launch.tick) <= 1 && sameDisplay(display, launch.display)
    && (trident || display.maxAmount > 1 || remaining <= 1);
  const broke = (!ranged || trident) && remaining <= (trident ? 1 : 2)
    && wear && tick === wear.tick && (!wear.display || sameDisplay(display, wear.display));
  if (!fired && !broke) return;

  if (!ranged) {
    meleeWear.delete(id);
    missing.confirmed = true;
    rememberBrokenDisplay(id, display);
    system.run(() => {
      if (missingDisplays.get(id) !== missing) return;
      missingDisplays.delete(id);
      if (player.isValid && inventory.isValid && !sameDisplay(display, inventory.getItem(DISPLAY_SLOT))) {
        syncMeleeDamage(inventory, display, true);
      }
    });
    return;
  }

  missingDisplays.delete(id);
  if (fired) rangedLaunches.delete(id);
  else meleeWear.delete(id);
  const slot = sourceSlot(inventory, display);
  const original = slot === undefined ? undefined : inventory.getItem(slot);
  if (!original || slot === undefined) return;
  if (!fired && trident) rememberBrokenDisplay(id, display, original);
  if (original.amount > 1) {
    original.amount--;
    inventory.setItem(slot, original);
  } else {
    inventory.setItem(slot);
  }
}

/** @param {Player} player @param {Stack} [used] */
function recordMeleeWear(player, used) {
  const inventory = player.isValid && player.getComponent("minecraft:inventory")?.container;
  if (!inventory || player.selectedSlotIndex !== DISPLAY_SLOT) return;
  const display = used ?? inventory.getItem(DISPLAY_SLOT);
  if (display && meleeDamageOffset(display) === undefined
      && !(display.typeId === TRIDENT && isRangedDisplay(display))) return;
  meleeWear.set(player.id, { display, tick: system.currentTick });
  reconcileMissingDisplay(player, inventory);
}

/** @param {string} id */
export function clearDisplaySession(id) {
  missingDisplays.delete(id);
  brokenMeleeDisplays.delete(id);
  meleeWear.delete(id);
  rangedLaunches.delete(id);
}

/** 初始化装备服务：注册自定义组件、加载 DP 持久化配置与物品声明、监听耐久和展示槽变化 */
export function initEquipmentService() {
  system.beforeEvents.startup.subscribe(({ itemComponentRegistry }) => {
    itemComponentRegistry.registerCustomComponent(WEAPON_COMPONENT, {});
    itemComponentRegistry.registerCustomComponent(ARMOR_COMPONENT, {});
  });

  world.afterEvents.worldLoad.subscribe(() => {
    // 先加载物品组件默认值，再应用世界里的编辑和删除记录。
    for (const itemType of ItemTypes.getAll()) {
      if (itemType.id.startsWith("minecraft:")) continue;
      let item;
      try {
        item = new ItemStack(itemType);
      } catch {
        continue;
      }
      const wComp = !weaponRegistry.has(itemType.id) && item.getComponent(WEAPON_COMPONENT);
      if (wComp) {
        try {
          weaponRegistry.registerBuiltIn(itemType.id, { .../** @type {any} */ (wComp.customComponentParameters.params), item: itemType.id });
        } catch (error) {
          console.warn(`[Gold Equipment] 物品 ${itemType.id} 武器声明失败: ${error}`);
        }
      }
      const aComp = !armorRegistry.has(itemType.id) && item.getComponent(ARMOR_COMPONENT);
      if (aComp) {
        try {
          armorRegistry.registerBuiltIn(itemType.id, { .../** @type {any} */ (aComp.customComponentParameters.params), item: itemType.id });
        } catch (error) {
          console.warn(`[Gold Equipment] 物品 ${itemType.id} 防具声明失败: ${error}`);
        }
      }
    }

    for (const key of world.getDynamicPropertyIds()) {
      const isArmor = key.startsWith(ARMOR_DP_PREFIX);
      if (!isArmor && !key.startsWith(WEAPON_DP_PREFIX)) continue;
      const spec = readJsonProperty(world, key, null);
      if (!spec || typeof spec.item !== "string") continue;
      const registry = isArmor ? armorRegistry : weaponRegistry;
      try {
        if (spec.deleted === true) registry.delete(spec.item);
        else registry.register(spec.item, spec, { allowOverrideBuiltIn: true });
      } catch (error) {
        console.warn(`[Gold Equipment] 加载配置 ${key} 失败: ${error}`);
      }
    }
  });

  const queueSync = (/** @type {Player} */ player, /** @type {Stack} */ item) => {
    if (isRangedDisplay(item)) system.run(() => syncRangedDisplayState(player, item));
  };
  world.afterEvents.itemCompleteUse.subscribe(({ source, itemStack }) => queueSync(source, itemStack));
  world.afterEvents.itemUse.subscribe(({ source, itemStack }) => queueSync(source, itemStack));
  world.beforeEvents.playerLeave.subscribe(({ player }) => clearDisplaySession(player.id));
  world.afterEvents.playerSpawn.subscribe(({ player }) => clearDisplaySession(player.id));
  world.afterEvents.entityHitEntity.subscribe(({ damagingEntity }) => {
    if (damagingEntity.typeId === "minecraft:player") recordMeleeWear(/** @type {Player} */ (damagingEntity));
  });
  world.afterEvents.playerBreakBlock.subscribe(({ player, itemStackBeforeBreak, itemStackAfterBreak }) => {
    if (itemStackBeforeBreak && !itemStackAfterBreak) recordMeleeWear(player, itemStackBeforeBreak);
  });

  world.afterEvents.playerInventoryItemChange.subscribe(({ player, inventoryType, slot, beforeItemStack, itemStack }) => {
    const displayChanged = inventoryType === PlayerInventoryType.Hotbar && slot === DISPLAY_SLOT;
    if (!player.isValid || (!displayChanged && !isRangedDisplay(itemStack))) return;
    const inventory = player.getComponent("minecraft:inventory")?.container;
    if (!inventory) return;
    if (displayChanged && beforeItemStack && !itemStack
        && (meleeDamageOffset(beforeItemStack) !== undefined || isRangedDisplay(beforeItemStack))) {
      const id = player.id;
      const previous = missingDisplays.get(id);
      if (previous && sameDisplay(beforeItemStack, previous.display)) return;
      const missing = { display: beforeItemStack, tick: system.currentTick };
      missingDisplays.set(id, missing);
      reconcileMissingDisplay(player, inventory);
      system.runTimeout(() => {
        if (missingDisplays.get(id) === missing) missingDisplays.delete(id);
      }, 2);
      return;
    }
    if (displayChanged && meleeDamageOffset(beforeItemStack) !== undefined && itemStack && meleeDamageOffset(itemStack) !== undefined) {
      syncMeleeDamage(inventory, itemStack);
    }
    if (!itemStack || !isRangedDisplay(itemStack) || itemStack.maxAmount > 1) return;
    if (displayChanged && sourceSlot(inventory, itemStack) !== undefined) {
      const missing = missingDisplays.get(player.id);
      if (isRangedDisplay(beforeItemStack) || (missing && sameDisplay(missing.display, itemStack))) {
        syncRangedDisplayState(player, itemStack);
        missingDisplays.delete(player.id);
      }
      return;
    }
    for (let i = 0; i < inventory.size; i++) {
      const returned = inventory.getItem(i);
      if (!returned || !isRangedDisplay(returned)
          || returned.getDynamicProperty(DISPLAY_SOURCE) !== itemStack.getDynamicProperty(DISPLAY_SOURCE)) continue;
      if (i === DISPLAY_SLOT && matchesRangedDisplay(returned, inventory.getItem(WEAPON_SLOT))) continue;
      const origSlot = sourceSlot(inventory, returned);
      if (origSlot !== undefined) {
        const missing = missingDisplays.get(player.id);
        if (missing && sameDisplay(missing.display, returned)) {
          inventory.setItem(origSlot, restoreRangedItem(returned));
          missingDisplays.delete(player.id);
        }
        inventory.setItem(i);
        continue;
      }
      inventory.setItem(i, restoreRangedItem(returned));
      if (i !== WEAPON_SLOT && !inventory.getItem(WEAPON_SLOT)) inventory.moveItem(i, WEAPON_SLOT, inventory);
    }
  });
}

// 第一格是系统展示位。只有与上阵原件存在明确关联的副本才能用于品质编辑。
export function heldQualityItem(player) {
  const selected = player.selectedSlotIndex;
  const inventory = player.getComponent("minecraft:inventory")?.container;
  const held = inventory?.getItem(selected);
  if (!held) throw new Error("请先手持有属性的物品");
  let slot = selected;
  let stack = held;
  let display;
  if (selected === DISPLAY_SLOT && held.lockMode === ItemLockMode.slot) {
    slot = WEAPON_SLOT;
    stack = inventory.getItem(slot);
    if (!stack || !(matchesMeleeDisplay(held, stack) || matchesRangedDisplay(held, stack))) {
      throw new Error("无法确认展示品原件，请将实际装备放在其他快捷栏格并手持");
    }
    display = held;
  }
  const definition = getWeapon(stack.typeId) ?? getArmor(stack.typeId);
  return { selected, slot, stack, display, inventory, definition };
}

export function writeHeldQualityItem(target, next) {
  const { inventory, slot, stack, display } = target;
  if (!display) {
    inventory.setItem(slot, next);
    return;
  }
  const replica = display.clone();
  replica.setLore(next.getLore());
  replica.nameTag = isRangedDisplay(display) ? next.nameTag : next.nameTag?.split("\n")[0] || target.definition.displayName;
  inventory.setItem(slot, next);
  try {
    inventory.setItem(DISPLAY_SLOT, replica);
  } catch (error) {
    inventory.setItem(slot, stack);
    throw error;
  }
}
