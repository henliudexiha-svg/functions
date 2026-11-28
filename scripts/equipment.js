import { EquipmentSlot, GameMode, ItemLockMode, ItemStack, ItemTypes, PlayerInventoryType, system, world } from "@minecraft/server";
import { EMPTY_WEAPON, getArmor, getWeapon, isLegacyWeaponDisplay, TRIDENT } from "./weapons.js";

/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").ItemStack} Stack */
/** @typedef {import("@minecraft/server").Container} Container */
/** @typedef {{ lockMode: ItemLockMode, keepOnDeath: boolean }} RangedDisplayData */
/** @typedef {{ display: Stack, tick: number, confirmed?: boolean }} MissingDisplay */

export const DISPLAY_SLOT = 0;
const WEAPON_SLOT = 9;
const TRIAL_ITEM = "minecraft:ender_pearl";
const BARRIER = "minecraft:barrier";
const DISPLAY_PROPERTY = "gold:weapon_display";
const DISPLAY_SOURCE = "gold:ranged_source"; // 旧版远程展示品也使用此键。
const RANGED_DISPLAY = "gold:ranged_display";
const MELEE_DAMAGE_OFFSET = "gold:melee_damage_offset";
const RANGED_SLOT_MIGRATED = "gold:ranged_slot_migrated";
let nextDisplaySource = 0;
/** @type {Map<string, { display: Stack, source?: Stack }>} */
const brokenMeleeDisplays = new Map();
/** @type {Map<string, MissingDisplay>} */
const missingDisplays = new Map();
/** @type {Map<string, { display?: Stack, tick: number }>} */
const meleeWear = new Map();
/** @type {Map<string, { display: Stack, tick: number }>} */
const rangedLaunches = new Map();

/** @param {string} [typeId] */
export function nativeRangedWeapon(typeId) {
  const weapon = typeId ? getWeapon(typeId) : undefined;
  return weapon?.projectile ? weapon : undefined;
}

const armorSlots = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet];
const RESERVED_SLOTS = new Set([8, WEAPON_SLOT, 35]);

/** @param {Player} player */
export function equippedWeapon(player) {
  const inventory = player.getComponent("minecraft:inventory")?.container;
  const item = inventory?.getItem(WEAPON_SLOT);
  let weapon = item && getWeapon(item.typeId);
  if (item && weapon?.data !== undefined) {
    // Script API 2.4.0 无法直接读取 aux，继续识别旧存档里的 data=10 陶片。
    try {
      const result = player.runCommand(`testfor @s[hasitem={item=${item.typeId},data=${weapon.data},location=slot.inventory,slot=0}]`);
      if (!result.successCount) weapon = undefined;
    } catch {
      weapon = undefined;
    }
  }
  return { inventory, item, weapon: weapon ?? EMPTY_WEAPON };
}

/** @param {Player} player @param {import("./weapons.js").Weapon} [weapon] */
export function equipmentKeys(player, weapon = equippedWeapon(player).weapon) {
  const keys = [weapon.scoreKey];
  const equipment = player.getComponent("minecraft:equippable");
  for (const slot of armorSlots) {
    const type = equipment?.getEquipment(slot)?.typeId;
    const armor = type ? getArmor(type) : undefined;
    if (armor) keys.push(armor.scoreKey);
  }
  return keys;
}

/**
 * @param {Player} player
 * @param {ReturnType<typeof equippedWeapon>} gear
 * @param {boolean} trial
 * @param {boolean} disarmed
 */
export function refreshDisplay(player, { inventory, item, weapon }, trial, disarmed) {
  if (!inventory) return;
  const equipment = player.getComponent("minecraft:equippable");
  const helmet = equipment?.getEquipment(EquipmentSlot.Head);
  if (equipment && helmet?.typeId === "gold:tk" && helmet.lockMode === ItemLockMode.slot) {
    equipment.setEquipment(EquipmentSlot.Head);
  }

  const type = trial ? TRIAL_ITEM : disarmed ? BARRIER : weapon.display;
  const name = trial || disarmed ? undefined : weapon.type === 0 ? weapon.name : item?.nameTag?.split("\n")[0] || weapon.displayName;
  const current = inventory.getItem(DISPLAY_SLOT);
  if (!current && missingDisplays.has(player.id)) return;
  const meleeOffset = meleeDamageOffset(current);
  const isDisplay = current?.lockMode === ItemLockMode.slot && (isRangedDisplay(current) || meleeOffset !== undefined
    || (current.keepOnDeath && (current.typeId === TRIAL_ITEM || current.typeId === BARRIER
      || isLegacyWeaponDisplay(current.typeId) || player.getDynamicProperty(DISPLAY_PROPERTY) === current.typeId)));
  const equipNative = !trial && !disarmed && weapon.projectile !== undefined && item !== undefined;
  const melee = !trial && !disarmed && !weapon.projectile && !weapon.skill && weapon.type !== 0
    && item?.maxAmount === 1 ? item.getComponent("minecraft:durability") : undefined;
  if (equipNative && matchesRangedDisplay(current, item)) return;
  if (!equipNative && isDisplay && current.typeId === type && (current.nameTag || undefined) === (name || undefined)) {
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
  const displayDurability = melee && display.maxAmount === 1 ? display.getComponent("minecraft:durability") : undefined;
  if (item && melee && melee.maxDurability > 0 && displayDurability && displayDurability.maxDurability > 0) {
    // 展示品和原件的耐久上限可能不同。保留偏移量来同步相同的磨损点数。
    displayDurability.damage = Math.min(melee.damage, Math.max(0, displayDurability.maxDurability - 1));
    display.setDynamicProperty(DISPLAY_SOURCE, linkDisplaySource(inventory, item));
    display.setDynamicProperty(MELEE_DAMAGE_OFFSET, melee.damage - displayDurability.damage);
    const unbreaking = item.getComponent("minecraft:enchantable")?.getEnchantment("unbreaking");
    const enchantable = display.getComponent("minecraft:enchantable");
    if (unbreaking && enchantable?.canAddEnchantment(unbreaking)) enchantable.addEnchantment(unbreaking);
  }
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

/** @param {string} playerId @param {Stack} display @param {Stack} [source] */
function rememberBrokenDisplay(playerId, display, source) {
  const entry = { display, source };
  brokenMeleeDisplays.set(playerId, entry);
  system.runTimeout(() => {
    if (brokenMeleeDisplays.get(playerId) === entry) brokenMeleeDisplays.delete(playerId);
  }, 2);
}

/** 将旧版本已移到第一格的远程原件归还武器位。 @param {Player} player */
export function migrateRangedSlot(player) {
  if (player.getDynamicProperty(RANGED_SLOT_MIGRATED)) return;
  const inventory = player.getComponent("minecraft:inventory")?.container;
  if (!inventory) return;
  const current = inventory.getItem(DISPLAY_SLOT);
  if (current && current.lockMode !== ItemLockMode.slot && nativeRangedWeapon(current.typeId)
      && !inventory.getItem(WEAPON_SLOT)) {
    inventory.moveItem(DISPLAY_SLOT, WEAPON_SLOT, inventory);
  }
  player.setDynamicProperty(RANGED_SLOT_MIGRATED, true);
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

/** @param {Container} inventory @param {Stack} display
 * @param {(display: Stack, source: Stack | undefined) => boolean} [matches] */
function sourceSlot(inventory, display, matches = matchesRangedDisplay) {
  if (matches(display, inventory.getItem(WEAPON_SLOT))) return WEAPON_SLOT;
  // 原件可能已经挪到背包的另一格。
  if (display.maxAmount === 1) {
    for (let slot = 1; slot < inventory.size; slot++) {
      if (slot !== WEAPON_SLOT && matches(display, inventory.getItem(slot))) return slot;
    }
  }
  return undefined;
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

/** @param {Player} player @param {Stack} display @param {number} tick */
export function confirmRangedLaunch(player, display, tick) {
  const inventory = player.isValid && player.getComponent("minecraft:inventory")?.container;
  if (!inventory) return;
  rangedLaunches.set(player.id, { display, tick });
  reconcileMissingDisplay(player, inventory);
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
function clearDisplaySession(id) {
  missingDisplays.delete(id);
  brokenMeleeDisplays.delete(id);
  meleeWear.delete(id);
  rangedLaunches.delete(id);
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
  if (damage >= original.maxDurability) {
    inventory.setItem(slot);
  } else if (damage > original.damage) {
    original.damage = damage;
    inventory.setItem(slot, source);
  }
}

/** @param {Player} player */
export function syncMeleeDisplay(player) {
  const inventory = player.getComponent("minecraft:inventory")?.container;
  const display = inventory?.getItem(DISPLAY_SLOT);
  if (inventory && display && meleeDamageOffset(display) !== undefined) syncMeleeDamage(inventory, display);
}

/** @param {Stack} display */
function restoreRangedItem(display) {
  const source = display.clone();
  const data = /** @type {RangedDisplayData} */ (JSON.parse(String(source.getDynamicProperty(RANGED_DISPLAY))));
  source.lockMode = data.lockMode;
  source.keepOnDeath = data.keepOnDeath;
  source.setDynamicProperty(RANGED_DISPLAY);
  return source;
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

/** @param {Player} player @param {Stack} item */
function queueNativeStateSync(player, item) {
  if (isRangedDisplay(item)) system.run(() => syncRangedDisplayState(player, item));
}

world.afterEvents.itemCompleteUse.subscribe(({ source, itemStack }) => queueNativeStateSync(source, itemStack));
world.afterEvents.itemUse.subscribe(({ source, itemStack }) => queueNativeStateSync(source, itemStack));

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
    // 读档或退出也可能短暂出现空槽，只有同一轮的使用证据才能移除原件。
    reconcileMissingDisplay(player, inventory);
    system.runTimeout(() => {
      if (missingDisplays.get(id) === missing) missingDisplays.delete(id);
    }, 2);
    return;
  }
  if (displayChanged && meleeDamageOffset(beforeItemStack) !== undefined
      && itemStack && meleeDamageOffset(itemStack) !== undefined) {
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

  // 原版三叉戟回收会把投出的那份放进玩家物品栏。去掉展示锁并优先归回武器位。
  for (let index = 0; index < inventory.size; index++) {
    const returned = inventory.getItem(index);
    if (!returned || !isRangedDisplay(returned)
        || returned.getDynamicProperty(DISPLAY_SOURCE) !== itemStack.getDynamicProperty(DISPLAY_SOURCE)) continue;
    if (index === DISPLAY_SLOT && matchesRangedDisplay(returned, inventory.getItem(WEAPON_SLOT))) continue;
    const originalSlot = sourceSlot(inventory, returned);
    if (originalSlot !== undefined) {
      const missing = missingDisplays.get(player.id);
      if (missing && sameDisplay(missing.display, returned)) {
        inventory.setItem(originalSlot, restoreRangedItem(returned));
        missingDisplays.delete(player.id);
      }
      inventory.setItem(index);
      continue;
    }
    inventory.setItem(index, restoreRangedItem(returned));
    if (index !== WEAPON_SLOT && !inventory.getItem(WEAPON_SLOT)) inventory.moveItem(index, WEAPON_SLOT, inventory);
  }
});
