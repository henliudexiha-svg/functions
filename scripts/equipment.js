import { EquipmentSlot, ItemLockMode, ItemStack, ItemTypes } from "@minecraft/server";
import { EMPTY_WEAPON, getArmor, getWeapon, isLegacyWeaponDisplay } from "./weapons.js";

/** @typedef {import("@minecraft/server").Player} Player */

export const DISPLAY_SLOT = 0;
const WEAPON_SLOT = 9;
const TRIAL_ITEM = "minecraft:ender_pearl";
const BARRIER = "minecraft:barrier";
const DISPLAY_PROPERTY = "gold:weapon_display";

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
  if (!weapon) {
    const held = inventory?.getItem(DISPLAY_SLOT);
    const ranged = nativeRangedWeapon(held?.typeId);
    if (ranged) return { inventory, item: held, weapon: ranged, slot: DISPLAY_SLOT };
  }
  return { inventory, item, weapon: weapon ?? EMPTY_WEAPON, slot: WEAPON_SLOT };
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
export function refreshDisplay(player, { inventory, item, weapon, slot }, trial, disarmed) {
  if (!inventory) return;
  const equipment = player.getComponent("minecraft:equippable");
  const helmet = equipment?.getEquipment(EquipmentSlot.Head);
  if (equipment && helmet?.typeId === "gold:tk" && helmet.lockMode === ItemLockMode.slot) {
    equipment.setEquipment(EquipmentSlot.Head);
  }

  const type = trial ? TRIAL_ITEM : disarmed ? BARRIER : weapon.display;
  const name = trial || disarmed ? undefined : weapon.type === 0 ? weapon.name : item?.nameTag?.split("\n")[0] || weapon.displayName;
  const current = inventory.getItem(DISPLAY_SLOT);
  const isDisplay = current?.lockMode === ItemLockMode.slot && (current.typeId === TRIAL_ITEM || current.typeId === BARRIER
    || isLegacyWeaponDisplay(current.typeId) || player.getDynamicProperty(DISPLAY_PROPERTY) === current.typeId);
  const equipNative = !trial && !disarmed && weapon.projectile !== undefined;
  if (equipNative && slot === DISPLAY_SLOT) return;
  const durability = current?.getComponent("minecraft:durability")?.damage ?? 0;
  if (isDisplay && current.typeId === type && (current.nameTag || undefined) === (name || undefined)
      && durability === 0) return;
  const displayType = equipNative ? undefined : ItemTypes.get(type);
  if (!equipNative && !displayType) return;

  if (current && !isDisplay) {
    // 升级旧世界时保留玩家原本占用热栏的物品，满背包时等待玩家腾出空间。
    let freeSlot = nativeRangedWeapon(current.typeId) && !inventory.getItem(WEAPON_SLOT) ? WEAPON_SLOT : 1;
    if (freeSlot !== WEAPON_SLOT) {
      while (freeSlot < inventory.size && (RESERVED_SLOTS.has(freeSlot) || inventory.getItem(freeSlot))) freeSlot++;
    }
    if (freeSlot === inventory.size) return;
    inventory.moveItem(DISPLAY_SLOT, freeSlot, inventory);
  }

  if (!displayType) {
    // 移动原物品，让原版处理装填、耐久和三叉戟回收。
    inventory.swapItems(WEAPON_SLOT, DISPLAY_SLOT, inventory);
    if (isDisplay) inventory.setItem(WEAPON_SLOT);
    player.setDynamicProperty(DISPLAY_PROPERTY);
    return;
  }

  const display = new ItemStack(displayType);
  display.lockMode = ItemLockMode.slot;
  display.keepOnDeath = true;
  if (name) display.nameTag = name;
  inventory.setItem(DISPLAY_SLOT, display);
  player.setDynamicProperty(DISPLAY_PROPERTY, type);
}

/** @param {Player} player @param {string} display */
export function isHoldingDisplay(player, display) {
  if (player.selectedSlotIndex !== DISPLAY_SLOT) return false;
  const item = player.getComponent("minecraft:inventory")?.container?.getItem(DISPLAY_SLOT);
  return item?.typeId === display && item.lockMode === ItemLockMode.slot;
}
