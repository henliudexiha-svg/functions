import { createScoreboard } from "./scoreboard.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { test } from "node:test";

// 隔离这组模拟世界和事件订阅，允许和合成测试在同一进程运行。
const server = `
  export const world = {}, system = {},
    GameMode = {}, EquipmentSlot = {}, EntityTypes = {}, ItemLockMode = {},
    CommandPermissionLevel = {}, CustomCommandSource = {}, CustomCommandStatus = {}, PlayerPermissionLevel = {},
    ItemStack = {}, ItemTypes = {}, PlayerInventoryType = {};
`;
const ui = "export const ActionFormData = {}, MessageFormData = {}, ModalFormData = {}, FormCancelationReason = {};";
const hook = registerHooks({ resolve(name, ctx, next) {
  const shim = name === "@minecraft/server" ? server : name === "@minecraft/server-ui" ? ui : undefined;
  if (shim) return { url: "data:text/javascript," + encodeURIComponent(shim), shortCircuit: true };
  const result = next(name, ctx);
  if (result.url.includes("/scripts/")) result.url += "?consumables";
  return result;
} });
const { world, system } = await import("@minecraft/server");
const { initConsumableService } = await import("../scripts/backend/consumable-service.js");
const { tickPlayerSecond, applyNaturalRegen } = await import("../scripts/backend/cultivation-service.js");
const { applyComputedStats, getProfile, unloadProfile } = await import("../scripts/backend/player-state.js");
const { computePlayerStats } = await import("../scripts/backend/stat-pipeline.js");
const { initFeedbackRenderer } = await import("../scripts/frontend/feedback-renderer.js");
const { renderPlayerHud } = await import("../scripts/frontend/hud-manager.js");
const { initQualityStore, changeQuality } = await import("../scripts/backend/item-quality.js");
const { getPill } = await import("../scripts/backend/quality-definitions.js");
hook.deregister();

function properties() {
  const data = new Map();
  return { getDynamicProperty: key => data.get(key), setDynamicProperty: (key, value) => data.set(key, value) };
}
let complete;
system.runTimeout = fn => fn();
system.beforeEvents = { startup: { subscribe() {} } };
Object.assign(world, properties(), { scoreboard: createScoreboard(), afterEvents: {
  worldLoad: { subscribe() {} }, itemCompleteUse: { subscribe(fn) { complete = fn; } },
} });
initQualityStore(world);
initConsumableService();
initFeedbackRenderer();

class Stack {
  constructor(typeId) { this.typeId = typeId; this.lore = []; }
  getLore() { return this.lore; }
  setLore(lines) { this.lore = lines; }
  clone() { return Object.assign(new Stack(this.typeId), this); }
}

function setup(id, hp, mana) {
  const player = { ...properties(), id, isValid: true, hasTag: tag => tag === "初始化",
    sendMessage(text) { this.message = text; },
    playSound() {},
    onScreenDisplay: { setTitle() {}, setActionBar(text) { player.hud = text; } },
  };
  Object.assign(getProfile(player), { realm: 3, hp, mana, hudMode: "none" });
  const sync = () => {
    const p = getProfile(player);
    const stats = computePlayerStats({ realmLevel: p.realm, treasureId: 0, buffs: p.buffs,
      technique: { type: 1, attributes: { maxMana: 50, manaRegen: 3 } } });
    applyComputedStats(player, stats, 0);
    renderPlayerHud(player, []);
  };
  sync();
  return { player, sync, eat: item => complete({ source: player, itemStack: typeof item === "string" ? new Stack(item) : item }) };
}

test("回春丹满血服用时仍计时，受伤后按秒恢复，关闭 HUD 时也提示剩余药效", () => {
  const { player, sync, eat } = setup("hp", 350, 35);
  eat("gold:dy_hcd");
  const p = getProfile(player);
  for (let i = 0; i < 36; i++) tickPlayerSecond(player);
  assert.equal(p.buffs.healthRegen.remaining, 64);
  assert.deepEqual([p.hp, p.mana], [350, 35]);
  p.hp = 320;
  tickPlayerSecond(player);
  assert.equal(p.hp, 333);
  assert.match(player.message, /回血.*13.*100秒.*生命已满/);
  p.hudMode = "personal";
  sync();
  assert.match(player.hud, /回血.*13.*63秒/);
  p.hudMode = "combat";
  sync();
  assert.match(player.hud, /回血.*13.*63秒/);
});

test("自然恢复与回春丹、回灵丹分别结算，最后一秒不重复加药效", () => {
  const { player, sync, eat } = setup("both", 10, 5);
  eat("gold:dy_hcd");
  eat("gold:dy_hld");
  const p = getProfile(player);
  sync();
  tickPlayerSecond(player);
  applyNaturalRegen(player);
  assert.deepEqual([p.hp, p.mana], [10 + 13 + 3, 5 + 10 + 5]);
  assert.equal(p.buffs.manaRegen.remaining, 74);
  for (let i = 1; i < 74; i++) tickPlayerSecond(player);
  assert.deepEqual([p.hp, p.mana], [350, 275]);
  p.mana = 20;
  sync();
  tickPlayerSecond(player);
  applyNaturalRegen(player);
  assert.equal(p.mana, 35);
  assert.equal(p.buffs.manaRegen, undefined);
  tickPlayerSecond(player);
  assert.equal(p.mana, 35);
  assert.equal(p.buffs.healthRegen.remaining, 24);
});

test("带品质回灵丹使用实际强度和时长，重复服用合并后重载仍有效", () => {
  const { player, sync, eat } = setup("quality", 140, 0);
  const item = new Stack("gold:dy_hld");
  const pill = changeQuality(item, getPill(item.typeId), {
    id: "fine", name: "精良", multiplier: 1.5, attributes: ["manaRegen"],
  }, { manaRegen: 12, manaRegenSeconds: 3 });
  eat(pill);
  tickPlayerSecond(player);
  eat(pill);
  assert.match(player.message, /回灵.*18.*5秒/);
  unloadProfile(player.id);
  sync();
  const p = getProfile(player);
  for (let i = 0; i < 6; i++) tickPlayerSecond(player);
  assert.equal(p.mana, 108);
  assert.equal(p.buffs.manaRegen, undefined);
  assert.equal(p.hp, 140);
});

test("玲珑丹同时回复两种资源，各自受上限限制，到期后清除面板提示", () => {
  const { player, sync, eat } = setup("dual", 348, 275);
  getProfile(player).hudMode = "combat";
  eat("gold:lq_lld");
  assert.match(player.message, /回血.*5.*60秒.*回灵.*5.*60秒.*灵力已满/);
  const p = getProfile(player);
  p.mana -= 10;
  tickPlayerSecond(player);
  assert.deepEqual([p.hp, p.mana], [350, 270]);
  for (let i = 1; i < 60; i++) tickPlayerSecond(player);
  sync();
  assert.deepEqual(p.buffs, {});
  assert.doesNotMatch(player.hud, /剩余/);
});
