import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createScoreboard } from "./scoreboard.mjs";

const server = `
  export const world = {}, system = {}, GameMode = {}, EquipmentSlot = {}, EntityTypes = {},
    ItemLockMode = {}, ItemStack = {}, ItemTypes = {}, PlayerInventoryType = {},
    CommandPermissionLevel = {}, CustomCommandSource = {}, CustomCommandStatus = {},
    PlayerPermissionLevel = {}, ScriptEventSource = {}, StructureSaveMode = {}, CustomCommandParamType = {};
`;
const ui = "export const ActionFormData = {}, MessageFormData = {}, ModalFormData = {}, FormCancelationReason = {};";
const hook = registerHooks({ resolve(name, ctx, next) {
  const shim = name === "@minecraft/server" ? server : name === "@minecraft/server-ui" ? ui : undefined;
  if (shim) return { url: "data:text/javascript," + encodeURIComponent(shim), shortCircuit: true };
  const result = next(name, ctx);
  if (result.url.includes("/scripts/")) result.url += "?scores";
  return result;
} });
const { world, system, ItemTypes } = await import("@minecraft/server");
const { getProfile, unloadProfile, saveProfile, resetProfile, saveProgressSnapshot, restoreProgressSnapshot } =
  await import("../scripts/backend/player-state.js");
const { initPlayerScores } = await import("../scripts/backend/player-scores.js");
function properties() {
  const data = new Map();
  return { getDynamicPropertyIds: () => [...data.keys()], getDynamicProperty: k => data.get(k), setDynamicProperty: (k, v) => data.set(k, v) };
}
const listeners = {};
const events = new Proxy({}, { get: (_, k) => ({ subscribe(fn) { (listeners[k] ??= []).push(fn); } }) });
const scoreboard = createScoreboard();
let online = [];
Object.assign(world, properties(), { scoreboard, beforeEvents: events, afterEvents: events, getPlayers: () => online });
Object.assign(system, { beforeEvents: events, afterEvents: events, runInterval() {}, runTimeout() {} });
await import("../scripts/main.js");
hook.deregister();
const board = id => scoreboard.getObjective(id);
function actor(id) {
  return { ...properties(), id, name: id, isValid: true, typeId: "minecraft:player", hasTag: () => false,
    getComponent: k => k === "minecraft:health" ? { currentValue: 20 } : undefined,
    getEffect() {}, addEffect() {}, sendMessage() {}, playSound() {}, onScreenDisplay: { setActionBar() {} },
    dimension: { getEntities: () => [] }, kill() { this.killed = true; } };
}
function sync(player) {
  online = [player];
  for (const fn of listeners.playerSpawn) fn({ player });
}
const stored = p => JSON.parse(p.getDynamicProperty("gold:profile_v2"));
assert.ok(listeners.worldLoad.includes(initPlayerScores));
ItemTypes.getAll = () => [];
for (const load of listeners.worldLoad) load();

test("空世界自动建表，初始化幂等，编号沿用旧世界计数器", () => {
  world.setDynamicProperty("gold:next_uid", 18);
  const p = actor("new");
  const profile = getProfile(p);
  assert.equal(profile.uid, 19);
  assert.equal(board("hp").getScore(p), 200);
  assert.equal(board("ls").getScore(p), 100);
  initPlayerScores();
  unloadProfile(p.id);
  assert.equal(getProfile(p).uid, 19);
  assert.equal(getProfile(actor("next")).uid, 20);
});

test("同一帧修改灵石，脚本接着增减，保存、刷新、重进均不覆盖", () => {
  const p = actor("wallet");
  const profile = getProfile(p);
  board("ls").setScore(p, 600);
  assert.equal(profile.spiritStone, 600);
  for (const fn of listeners.scriptEventReceive) fn({ id: "gold:grant_ls", sourceEntity: p, message: "-50" });
  assert.equal(board("ls").getScore(p), 550);
  saveProfile(p, { ...profile, crafts: { test: { level: 2 } } });
  sync(p);
  assert.equal(board("ls").getScore(p), 550);
  assert.equal(stored(p).spiritStone, undefined);
  unloadProfile(p.id);
  assert.equal(getProfile(p).spiritStone, 550);
  assert.equal(getProfile(p).crafts.test.level, 2);
});

test("迁移旧档优先保留档案数值，永久攻击只计算一次，其他加成保留", () => {
  const p = actor("legacy");
  board("ls").setScore(p, 3);
  p.setDynamicProperty("gold:profile_v2", JSON.stringify({ version: 2, realm: 5, spiritStone: 0, hp: 888,
    treasure: 1, extraStats: { attack: 12, maxHealth: 40 }, buffs: { attack: { power: 5, remaining: 3 } } }));
  sync(p);
  assert.equal(board("ls").getScore(p), 0);
  assert.equal(board("atk_plus").getScore(p), 12);
  assert.equal(board("atk").getScore(p), 82);
  assert.equal(board("atkatk").getScore(p), 87);
  assert.equal(board("hp2hp2").getScore(p), 1540);
  assert.deepEqual(stored(p).extraStats, { maxHealth: 40 });
  board("atk_plus").setScore(p, 21);
  board("ls").setScore(p, 24);
  unloadProfile(p.id);
  sync(p);
  sync(p);
  assert.equal(board("atk").getScore(p), 91);
  assert.equal(board("atkatk").getScore(p), 96);
  assert.equal(getProfile(p).spiritStone, 24);
  assert.equal(getProfile(p).hp, 888);
});

test("有分数无 DP 时继承分数，生命上限下降截断、升高不补血", () => {
  const p = actor("scores");
  board("ls").setScore(p, 0);
  board("hp").setScore(p, 200);
  board("dj").setScore(p, 1);
  sync(p);
  assert.equal(getProfile(p).spiritStone, 0);
  assert.equal(board("hp").getScore(p), 150);
  board("dj").setScore(p, 3);
  sync(p);
  assert.equal(board("hp2").getScore(p), 350);
  assert.equal(board("hp").getScore(p), 150);
});

test("在线生命归零走死亡结算，首次加载旧档生命异常只修复", () => {
  const p = actor("zero");
  board("hp").setScore(p, -10);
  sync(p);
  assert.equal(getProfile(p).hp, 1);
  assert.ok(!p.killed);
  board("hp").setScore(p, 0);
  sync(p);
  assert.ok(p.killed);
  assert.equal(board("hp").getScore(p), 100);
});

test("快照恢复永久攻击和剧情进度，修行重置清除永久攻击", () => {
  const p = actor("snapshot");
  const profile = getProfile(p);
  board("atk_plus").setScore(p, 7);
  board("jq").setScore(p, 15);
  saveProgressSnapshot(p);
  profile.attackPlus = 0;
  profile.storyDone = 0;
  restoreProgressSnapshot(p);
  assert.equal(board("atk_plus").getScore(p), 7);
  assert.equal(board("jq").getScore(p), 15);
  resetProfile(p);
  assert.equal(board("atk_plus").getScore(p), 0);
  assert.equal(board("jq").getScore(p), 15);
});

test("玩家分数互相独立，所有数值可直接修改且保存复杂数据时不回写", () => {
  const p = actor("a");
  const other = getProfile(actor("b"));
  const profile = getProfile(p);
  const fields = {
    uid: "uuid", realm: "dj", hp: "hp", exp: "jy", miasma: "zq", mana: "ll", shield: "shxs",
    spiritStone: "ls", gold: "yj", days: "day", treasure: "tdqw", technique: "gf",
    techniqueRemaining: "gftime", disarmTicks: "wqjx", storyDone: "jq", storyTarget: "jqa", attackPlus: "atk_plus",
  };
  for (const [field, id] of Object.entries(fields)) {
    board(id).setScore(p, 8);
    assert.equal(profile[field], 8, id);
    profile[field] += 1;
    assert.equal(board(id).getScore(p), 9, id);
    board(id).setScore(p, 5);
  }
  saveProfile(p);
  for (const [field, id] of Object.entries(fields)) {
    assert.equal(board(id).getScore(p), 5, id);
    assert.ok(!(field in stored(p)), id);
  }
  assert.equal(other.spiritStone, 100);
  assert.equal(other.attackPlus, 0);
});
