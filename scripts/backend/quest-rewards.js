import { EquipmentSlot, ItemLockMode, ItemStack, ItemTypes, world } from "@minecraft/server";
import { eventBus } from "../core/event-bus.js";
import { clampInt32, readMirrorScore } from "../core/storage.js";
import { getProfile } from "./player-state.js";
import { grantCultivation, grantCurrency } from "./cultivation-service.js";
import { equippedWeapon } from "./equipment-service.js";
import { consume } from "./crafting-items.js";

function slots(player) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  const items = [];
  for (let i = 0; i < (inv?.size ?? 0); i++) {
    const s = inv.getItem(i);
    // 跳过锁定的武器展示品和菜单雪球。
    if (s && (!s.lockMode || s.lockMode === ItemLockMode.none)) items[i] = s;
  }
  return { inv, items };
}

export function context(player, state) {
  let inventory, equipment;
  return {
    profile: getProfile(player), variables: state.variables, completed: state.completed,
    score: id => readMirrorScore(player, id), hasTag: t => player.hasTag(t),
    get dimension() { return player.dimension.id; },
    get location() { return player.location; },
    inventory() {
      if (inventory) return inventory;
      inventory = new Map();
      for (const s of slots(player).items) if (s) inventory.set(s.typeId, (inventory.get(s.typeId) ?? 0) + s.amount);
      return inventory;
    },
    equipment() {
      if (equipment) return equipment;
      const eq = player.getComponent("minecraft:equippable");
      const gear = equippedWeapon(player);
      equipment = new Set([EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet,
        EquipmentSlot.Offhand].map(slot => eq?.getEquipment(slot)?.typeId));
      if (gear.weapon.type) equipment.add(gear.item.typeId);
      return equipment;
    },
  };
}

// 复用合成系统的扣料核验与回滚，先准备好整份清单再扣。
export function withSubmission(player, submit, commit) {
  if (!submit?.size) return commit();
  const { inv, items } = slots(player);
  const needs = new Map(submit);
  const grid = items.map(s => {
    const amount = Math.min(needs.get(s.typeId) ?? 0, s.amount);
    if (!amount) return;
    needs.set(s.typeId, needs.get(s.typeId) - amount);
    return { amount };
  });
  if ([...needs.values()].some(n => n)) throw new Error("上交物品不足");
  const error = consume(inv, items, grid, 1);
  if (error) throw new Error(error);
  try { commit(); }
  catch (failure) {
    grid.forEach((need, slot) => { if (need) inv.setItem(slot, items[slot]); });
    throw failure;
  }
}

function attempt(player, label, action) {
  try { action(); }
  catch (error) {
    console.warn("[任务] " + player.name + " " + label + " " + error);
    eventBus.emit("ui:notice", { player, text: "§c任务结算异常，请联系管理员核对：" + label });
  }
}
export function execute(player, commands = []) {
  for (const cmd of commands) attempt(player, "事件命令", () => {
    if (!player.runCommand(cmd.trim().replace(/^\//, "")).successCount) throw new Error(cmd);
  });
}

export function checkRewards(r = {}) {
  for (const i of r.items ?? []) if (!ItemTypes.get(i.item)) throw new Error("奖励物品不存在 " + i.item);
  for (const s of r.scores ?? []) {
    if (!world.scoreboard.getObjective(s.objective)) throw new Error("奖励记分板不存在 " + s.objective);
  }
}

export function grantRewards(player, r = {}) {
  if (r.exp) attempt(player, "修为", () => grantCultivation(player, r.exp, true));
  for (const k of ["spiritStone", "gold"]) if (r[k]) attempt(player, k, () => grantCurrency(player, k, r[k]));
  if (r.attackPlus) attempt(player, "永久攻击", () => { getProfile(player).attackPlus += r.attackPlus; });
  for (const s of r.scores ?? []) attempt(player, s.objective, () => {
    const board = world.scoreboard.getObjective(s.objective);
    board.setScore(player, clampInt32((board.getScore(player) ?? 0) + s.amount));
  });
  for (const t of r.tags ?? []) attempt(player, t.tag, () => t.remove ? player.removeTag(t.tag) : player.addTag(t.tag));
  for (const entry of r.items ?? []) attempt(player, entry.item, () => {
    const inv = player.getComponent("minecraft:inventory")?.container;
    const type = ItemTypes.get(entry.item);
    const max = new ItemStack(type).maxAmount;
    for (let n = entry.amount; n > 0; n -= max) {
      const stack = new ItemStack(type, Math.min(max, n));
      const rest = inv ? inv.addItem(stack) : stack;
      if (rest) player.dimension.spawnItem(rest, player.location);
    }
  });
  execute(player, r.commands);
}
