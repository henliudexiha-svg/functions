import { registerHooks } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createScoreboard } from "./scoreboard.mjs";

const server = `
  export const world = {}, system = {}, GameMode = {}, EquipmentSlot = {}, EntityTypes = {},
    ItemLockMode = {none:"none"}, ItemTypes = {get: id => ({id}), getAll: () => []}, PlayerInventoryType = {},
    PlayerPermissionLevel = { Operator: 2 }, ScriptEventSource = {}, StructureSaveMode = {};
  export class ItemStack {
    constructor(type, amount=1) { this.typeId=type.id; this.amount=amount; this.maxAmount=64; }
    clone() { return new ItemStack({id:this.typeId},this.amount); }
    getComponent() { return this.typeId === "gold:chapter" ? { customComponentParameters: { params: world.chapter } } : undefined; }
  }
`;
const ui = `
  export const FormCancelationReason = {UserBusy:"busy"}, queue = [], titles = [];
  export class ActionFormData {
    title(t){titles.push(t);return this;} body(){return this;} button(){return this;}
    async show(){return queue.shift() ?? {canceled:true};}
  }
  export class ModalFormData extends ActionFormData {
    textField(){return this;} toggle(){return this;} dropdown(){return this;} submitButton(){return this;}
  }
`;
const hook = registerHooks({ resolve(name, ctx, next) {
  const source = name === "@minecraft/server" ? server : name === "@minecraft/server-ui" ? ui : null;
  if (source) return { url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true };
  const result = next(name, ctx);
  if (result.url.includes("/scripts/")) result.url += "?quest";
  return result;
} });
const { world, system, ItemStack, ItemTypes } = await import("@minecraft/server");
const { queue, titles } = await import("@minecraft/server-ui");
const { openQuestEditor } = await import("../scripts/frontend/quest-editor.js");
const { openQuestMenu } = await import("../scripts/frontend/quest-menu.js");
const { eventBus } = await import("../scripts/core/event-bus.js");
const { getProfile, saveProgressSnapshot, restoreProgressSnapshot } = await import("../scripts/backend/player-state.js");
const { initPlayerScores } = await import("../scripts/backend/player-scores.js");
const { catalog, manageQuests } = await import("../scripts/backend/quest-store.js");
const api = await import("../scripts/backend/quest-service.js");
const { initBridgeService } = await import("../scripts/backend/bridge-service.js");
hook.deregister();

function props() {
  const data = new Map();
  return { getDynamicProperty: k => data.get(k), getDynamicPropertyIds: () => [...data.keys()],
    setDynamicProperty(k, v) { if (v === undefined) data.delete(k); else data.set(k, v); } };
}
function actor(id) {
  const slots = [], commands = [], tags = new Set(), granted = [];
  const inv = { size: 36, getItem: i => slots[i], setItem: (i, s) => { slots[i] = s; },
    addItem: s => { granted.push(s); } };
  return { ...props(), id, name: id, isValid: true, typeId: "minecraft:player", commands, slots, granted,
    getComponent: k => k === "minecraft:inventory" ? { container: inv } : undefined,
    hasTag: t => tags.has(t), addTag: t => tags.add(t), removeTag: t => tags.delete(t),
    sendMessage() {}, runCommand(c) { commands.push(c); return { successCount: 1 }; } };
}
const events = {};
const bus = new Proxy({}, { get: (_, k) => ({ subscribe(fn) { events[k] = fn; } }) });
Object.assign(world, props(), { scoreboard: createScoreboard(), afterEvents: bus, getPlayers: () => [] });
Object.assign(system, { beforeEvents: bus, afterEvents: bus });
const op = { playerPermissionLevel: 2 };
const save = (draft, old) => {
  manageQuests(op, "save", { draft, id: old?.id, expected: old?.version });
  return catalog.sides.get(old?.id ?? world.getDynamicProperty("gold:side_quest_serial"));
};
const kill = (killer, name) => eventBus.emit("mob:killed", { killer, mob: "minecraft:zombie", name });
const score = (p, k) => world.scoreboard.getObjective(k).getScore(p);
const state = api.getQuestState;
const first = p => api.getAcceptedQuests(p)[0];
initPlayerScores();
api.initQuestService();
initBridgeService();
events.worldLoad();

test("新世界没有主线，两个悬赏均为手动，先杀怪不追溯", () => {
  const p = actor("new");
  kill(p, "千年僵尸");
  assert.equal(api.getQuestOverview(p).mainCount, 0);
  assert.equal(score(p, "rwa"), 0);
  assert.equal(api.questList(p, "side").length, 2);
  assert.equal(api.acceptQuest(p, 102), true);
  assert.equal(first(p).done, false);
  assert.ok(!api.acceptQuest(p, 102));
  assert.ok(!api.claimQuestReward(p, 102));
});

test("独立计数、重复接取、上次任务和快照恢复均不会清掉一次性领奖历史", () => {
  const p = actor("parallel");
  api.acceptQuest(p, 101);
  api.acceptQuest(p, 102);
  kill(p, "千年僵尸");
  assert.ok(api.claimQuestReward(p, 102));
  assert.equal(first(p).rows[0].value, 1);
  assert.ok(api.acceptQuest(p, 102));
  assert.equal(api.getAcceptedQuests(p)[1].done, false);
  saveProgressSnapshot(p);
  for (let i = 0; i < 9; i++) kill(p);
  assert.ok(api.claimQuestReward(p, 101));
  restoreProgressSnapshot(p);
  api.unloadQuestState(p.id);
  assert.ok(!api.claimQuestReward(p, 101));
  assert.ok(!api.acceptQuest(p, 101));
  assert.equal(p.granted[0].amount, 10);
  assert.equal(score(p, "rw"), 1);
  assert.equal(state(p).claimed.length, 1);
});

test("OP 和版本校验，编辑后已接取者保留旧目标和奖励，下架不影响交付", () => {
  assert.throws(() => manageQuests({}, "list"), /OP/);
  const p = actor("versions");
  const old = save({ name: "任务", objectives: [{ kind: "stone", target: 100 }], rewards: { attackPlus: 8 } });
  api.acceptQuest(p, old.id);
  save({ ...old, name: "改名", published: false, objectives: [{ kind: "kill", target: 3 }], rewards: {} }, old);
  assert.throws(() => save(old, old), /更新/);
  assert.ok(!api.acceptQuest(actor("other"), old.id));
  api.unloadQuestState(p.id);
  assert.equal(first(p).quest.name, "改名");
  assert.ok(api.claimQuestReward(p, old.id));
  assert.equal(score(p, "atk_plus"), 8);
});

test("接取条件、自动接取、放弃、追踪、冷却、命令按次执行", () => {
  const p = actor("auto");
  const q = save({ name: "自动", auto: true, repeatable: true, cooldown: 100,
    conditions: [{ kind: "tag", tag: "ok" }], objectives: [{ kind: "online_time", target: 1 }],
    onAccept: ["say a"], onComplete: ["say b"], onClaim: ["say c"] });
  api.tickQuests(p);
  assert.equal(first(p), undefined);
  p.addTag("ok");
  api.tickQuests(p);
  api.toggleTracking(p, q.id);
  assert.equal(first(p).tracked, false);
  api.abandonQuest(p, q.id);
  api.tickQuests(p);
  assert.equal(first(p), undefined);
  api.acceptQuest(p, q.id);
  api.tickQuests(p);
  api.tickQuests(p);
  assert.ok(api.claimQuestReward(p, q.id));
  assert.ok(!api.acceptQuest(p, q.id));
  assert.deepEqual(p.commands, ["say a", "say b", "say a", "say b", "say c"]);
});

test("接取后修改记分板立即影响领奖，锁定物品不参与上交，奖励支持分数和标签", () => {
  const p = actor("submit");
  const q = save({ name: "交付", objectives: [{ kind: "score", objective: "ls", operator: "=", target: 100 },
    { kind: "submit_item", item: "minecraft:paper", target: 4 }],
    rewards: { tags: [{ tag: "done" }], scores: [{ objective: "ls", amount: 50 }] } });
  api.acceptQuest(p, q.id);
  p.slots[0] = Object.assign(new ItemStack({ id: "minecraft:paper" }, 10), { lockMode: "slot" });
  p.slots[1] = new ItemStack({ id: "minecraft:paper" }, 2);
  assert.ok(!api.claimQuestReward(p, q.id));
  p.slots[2] = new ItemStack({ id: "minecraft:paper" }, 4);
  assert.ok(first(p).done);
  getProfile(p).spiritStone = 90;
  assert.ok(!api.claimQuestReward(p, q.id));
  getProfile(p).spiritStone = 100;
  assert.ok(api.claimQuestReward(p, q.id));
  assert.equal(p.slots[0].amount, 10);
  assert.equal(p.slots[1], undefined);
  assert.equal(p.slots[2].amount, 2);
  assert.equal(score(p, "ls"), 150);
  assert.ok(p.hasTag("done"));
});

test("挖掘、放置、伤害、合成、交互、使用和剧情指令接入服务", () => {
  const p = actor("events");
  const q = save({ name: "多目标", objectives: [
    { kind: "break_block", block: "x", target: 1 }, { kind: "place_block", block: "y", target: 1 },
    { kind: "damage", target: 42 }, { kind: "craft", item: "a", target: 2 },
    { kind: "interact", name: "npc", target: 1 }, { kind: "consume", item: "b", target: 1 },
    { kind: "event", event: "win", target: 1 },
  ] });
  api.acceptQuest(p, q.id);
  events.playerBreakBlock({ player: p, brokenBlockPermutation: { type: { id: "x" } } });
  events.playerPlaceBlock({ player: p, block: { typeId: "y" } });
  eventBus.emit("combat:damage", { player: p, amount: 42 });
  eventBus.emit("craft:produced", { player: p, item: "a", amount: 2 });
  events.playerInteractWithEntity({ player: p, target: { nameTag: "npc" } });
  events.itemCompleteUse({ source: p, itemStack: { typeId: "b" } });
  assert.equal(first(p).done, false);
  events.scriptEventReceive({ sourceEntity: p, id: "gold:quest_event", message: "win" });
  assert.ok(first(p).done);
});

test("游戏内表单能创建记分板支线、玩家接取和领取", async () => {
  const p = Object.assign(actor("editor"), op);
  const pick = selection => ({ selection });
  queue.push(pick(1), { formValues: ["表单测试", "", 0, 0, false, false, "0", true] },
    pick(2), pick(0), pick(1), pick(3), { formValues: ["ls", 0, "100", "灵石"] },
    { canceled: true }, pick(7), { canceled: true });
  await openQuestEditor(p);
  const q = [...catalog.sides.values()].at(-1);
  assert.equal(q.name, "表单测试");
  assert.equal(q.objectives[0].kind, "score");
  const index = api.questList(p, "side").findIndex(v => v.quest.id === q.id);
  queue.push(pick(2), pick(0), pick(index), pick(0), pick(index), pick(0));
  await openQuestMenu(p);
  assert.ok(titles.includes("任务中心"));
  assert.ok(state(p).claimed.includes(q.id));
});

test("删除支线取消离线进度，重启不回填默认支线，不复用编号", () => {
  const p = actor("offline");
  api.acceptQuest(p, 101);
  api.unloadQuestState(p.id);
  manageQuests(op, "delete", { id: 101, expected: 1 });
  catalog.sides.clear();
  events.worldLoad();
  assert.ok(!catalog.sides.has(101));
  assert.ok(!state(p).runs[101]);
  assert.ok(save({ name: "新任务", objectives: [{ kind: "kill", target: 1 }] }).id > 102);
});

test("从物品组件载入主线，分支、条件、战斗、检查点、自动衔接与重置", () => {
  const p = actor("story");
  world.chapter = { chapter: 1, name: "测试章", quests: [
    { id: 1, name: "测试", stages: [
      { id: "talk", type: "dialogue", text: ["你好"] },
      { id: "pick", type: "choice", options: [{ text: "走", next: "gift" }, { text: "留", next: "talk" }] },
      { id: "gift", type: "reward", rewards: { attackPlus: 3 }, set: { path: 1 } },
      { id: "check", type: "condition", condition: { kind: "variable", variable: "path", target: 1 }, next: "fight" },
      { id: "skip", type: "command", commands: ["say bad"] },
      { id: "fight", type: "battle", name: "甲", target: 1, commands: ["say fight"] },
    ] },
    { id: 2, name: "下一章", objective: { kind: "exp", target: 10 } },
  ] };
  ItemTypes.getAll = () => [{ id: "gold:chapter" }];
  events.worldLoad();
  api.tickQuests(p);
  assert.equal(first(p).stage.id, "talk");
  assert.ok(!api.claimQuestReward(p, 2));
  api.continueQuest(p, 1, { stage: "talk" });
  api.continueQuest(p, 1, { stage: "pick", choice: 0 });
  api.unloadQuestState(p.id);
  api.tickQuests(p);
  assert.deepEqual(p.commands, ["say fight"]);
  assert.equal(score(p, "atk_plus"), 3);
  kill(p, "甲");
  api.tickQuests(p);
  assert.ok(api.claimQuestReward(p, 1));
  assert.equal(score(p, "rwa"), 2);
  assert.equal(first(p).quest.id, 2);
  api.resetQuests(p);
  assert.equal(first(p).quest.id, 1);
});

test("写入领奖状态失败时退还已扣物品，允许重新结算", () => {
  const p = actor("failed-write");
  const q = save({ name: "写入测试", objectives: [{ kind: "submit_item", item: "a", target: 1 }], rewards: { gold: 10 } });
  p.slots[1] = new ItemStack({ id: "a" });
  api.acceptQuest(p, q.id);
  api.tickQuests(p);
  const set = p.setDynamicProperty;
  p.setDynamicProperty = (k, v) => {
    if (k === "gold:quests_v3") throw new Error("模拟写入失败");
    set(k, v);
  };
  assert.throws(() => api.claimQuestReward(p, q.id), /模拟写入失败/);
  assert.equal(p.slots[1].amount, 1);
  assert.equal(score(p, "yj"), 0);
  p.setDynamicProperty = set;
  assert.ok(api.claimQuestReward(p, q.id));
  assert.equal(score(p, "yj"), 10);
  assert.equal(p.slots[1], undefined);
});

test("损坏的支线记录不能清空玩家进度，修复后重新载入", () => {
  const p = actor("failed-config");
  api.acceptQuest(p, 102);
  const raw = p.getDynamicProperty("gold:quests_v3");
  const old = world.getDynamicProperty("gold:side_quest/102");
  world.setDynamicProperty("gold:side_quest/102", "{");
  events.worldLoad();
  assert.throws(() => state(p), /暂停任务读写/);
  assert.equal(p.getDynamicProperty("gold:quests_v3"), raw);
  world.setDynamicProperty("gold:side_quest/102", old);
  events.worldLoad();
  assert.ok(state(p).runs[102]);
});
