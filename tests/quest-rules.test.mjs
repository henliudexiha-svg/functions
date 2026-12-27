import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canAcceptQuest, createQuestState, formatQuestProgress, formatQuestRewards, formatQuestType,
  getAcceptedQuestList, getCurrentMainQuest, getQuestProgress, getQuestStatus,
  isMainQuestUnlocked, isQuestClaimable, normalizeQuestState, questMobKey,
} from "../scripts/backend/quest-rules.js";
import { QUESTS, getQuest } from "../scripts/data/quests.js";

/**
 * 本地样例任务表（规则逻辑与具体任务内容解耦，用样例表验证；
 * 真实数据表由用户维护，当前含主线「初聚灵力」与支线「清剿僵尸」「讨伐千年僵尸」）。
 */
const SAMPLE_QUESTS = Object.freeze([
  { id: 1, type: "main", name: "样例主线一", description: "突破练气。", objective: { kind: "realm", target: 1 }, rewards: { exp: 50, spiritStone: 50 } },
  { id: 2, type: "main", name: "样例主线二", description: "练气后期。", objective: { kind: "realm", target: 3 }, rewards: { exp: 150 } },
  { id: 3, type: "main", name: "样例主线三", description: "领悟功法。", objective: { kind: "technique", target: 1 }, rewards: { spiritStone: 100 } },
  { id: 101, type: "side", name: "样例支线·击杀", description: "击杀10只。", objective: { kind: "kill", target: 10 }, rewards: { exp: 100 } },
  { id: 103, type: "side", name: "样例支线·大击杀", description: "击杀200只。", objective: { kind: "kill", target: 200 }, rewards: { gold: 5 } },
  { id: 104, type: "side", name: "样例支线·天数", description: "修道3载。", objective: { kind: "days", target: 3 }, rewards: { exp: 150 } },
  { id: 107, type: "side", name: "样例支线·奇物", description: "拥有奇物。", objective: { kind: "treasure", target: 1 }, rewards: { exp: 300 } },
  { id: 108, type: "side", name: "样例支线·灵石", description: "灵石1000。", objective: { kind: "stone", target: 1000 }, rewards: { gold: 3 } },
  { id: 109, type: "side", name: "样例支线·僵尸", description: "击杀僵尸5只。", objective: { kind: "kill_mob", mob: "minecraft:zombie", label: "僵尸", target: 5 }, rewards: { exp: 1, spiritStone: 1, items: [{ item: "minecraft:diamond", amount: 10, label: "钻石" }] } },
  { id: 110, type: "side", name: "样例支线·修为", description: "修为10点。", objective: { kind: "exp", target: 10 }, rewards: { spiritStone: 2 } },
  { id: 111, type: "side", name: "样例支线·可重复", description: "击杀千年僵尸1只。", repeatable: true, objective: { kind: "kill_mob", name: "千年僵尸", label: "千年僵尸", target: 1 }, rewards: { exp: 1 } },
]);

/** @param {number} id */
function sample(id) {
  const quest = SAMPLE_QUESTS.find((q) => q.id === id);
  assert.ok(quest, `样例任务 ${id} 不存在`);
  return quest;
}

/** 凡人初始上下文 */
function baseCtx(overrides = {}) {
  return { realm: 0, technique: 0, treasure: 0, days: 0, spiritStone: 100, exp: 0, ...overrides };
}

const EMPTY_QUESTS = Object.freeze([]);

test("real quest table contains zombie side quest with item rewards", () => {
  const quest = getQuest(101);
  assert.ok(quest);
  assert.equal(quest.type, "side");
  assert.equal(quest.objective.kind, "kill_mob");
  assert.equal(quest.objective.mob, "minecraft:zombie");
  assert.equal(quest.objective.target, 10);
  assert.equal(quest.rewards.spiritStone, 1);
  assert.equal(quest.rewards.exp, 1);
  assert.deepEqual(quest.rewards.items, [{ item: "minecraft:diamond", amount: 10, label: "钻石" }]);
  assert.equal(getQuest(99999), undefined);
});

test("real quest table contains exp main quest and repeatable named side quest", () => {
  const main = getQuest(1);
  assert.ok(main);
  assert.equal(main.type, "main");
  assert.equal(main.objective.kind, "exp");
  assert.equal(main.objective.target, 10);
  const repeat = getQuest(102);
  assert.ok(repeat);
  assert.equal(repeat.type, "side");
  assert.equal(repeat.repeatable, true);
  assert.equal(repeat.objective.kind, "kill_mob");
  assert.equal(repeat.objective.name, "千年僵尸");
  assert.equal(repeat.objective.target, 1);
});

test("empty quest table yields safe defaults", () => {
  const state = normalizeQuestState({ claimed: [1, 101], accepted: [1], progress: { kills: 5 } }, EMPTY_QUESTS);
  assert.deepEqual(state.claimed, []);
  assert.deepEqual(state.accepted, []);
  assert.equal(state.progress.kills, 5);
  assert.equal(getCurrentMainQuest(state, EMPTY_QUESTS), undefined);
});

test("normalizeQuestState filters invalid ids and sanitizes kills", () => {
  const state = normalizeQuestState({ claimed: [1, 1, 99999, "2", 101], accepted: [101, 103], progress: { kills: -5 } }, SAMPLE_QUESTS);
  assert.deepEqual(state.claimed, [1, 101]);
  assert.deepEqual(state.accepted, [103]); // 已领取的 101 与非法 id 被过滤
  assert.equal(state.progress.kills, 0);
  const fresh = normalizeQuestState(null, SAMPLE_QUESTS);
  assert.deepEqual(fresh, { ...createQuestState(), accepted: [1] }); // 新玩家自动接受首个主线
  const fractional = normalizeQuestState({ progress: { kills: 7.9 } }, SAMPLE_QUESTS);
  assert.equal(fractional.progress.kills, 7);
});

test("legacy save without accepted auto-accepts current main quest", () => {
  const state = normalizeQuestState({ claimed: [1], progress: { kills: 4 } }, SAMPLE_QUESTS);
  assert.deepEqual(state.accepted, [2]);
});

test("main quests unlock sequentially after claiming previous reward", () => {
  const first = sample(1);
  const second = sample(2);
  const state = createQuestState();
  assert.equal(isMainQuestUnlocked(first, state, SAMPLE_QUESTS), true);
  assert.equal(isMainQuestUnlocked(second, state, SAMPLE_QUESTS), false);
  assert.equal(getQuestStatus(second, baseCtx({ realm: 9 }), state, SAMPLE_QUESTS), "locked");

  state.claimed.push(1);
  assert.equal(isMainQuestUnlocked(second, state, SAMPLE_QUESTS), true);
  assert.equal(canAcceptQuest(second, state, SAMPLE_QUESTS), true);
  state.accepted.push(2);
  assert.equal(getQuestStatus(second, baseCtx({ realm: 3 }), state, SAMPLE_QUESTS), "claimable");
});

test("side quests can be accepted in parallel regardless of main progress", () => {
  const state = createQuestState();
  state.accepted.push(101, 103, 104);
  state.progress.kills = 10;
  assert.equal(getQuestStatus(sample(101), baseCtx(), state, SAMPLE_QUESTS), "claimable");
  assert.equal(getQuestStatus(sample(103), baseCtx(), state, SAMPLE_QUESTS), "active");
  assert.equal(getQuestStatus(sample(104), baseCtx(), state, SAMPLE_QUESTS), "active");
  assert.equal(getAcceptedQuestList(state, baseCtx(), SAMPLE_QUESTS).length, 3);
});

test("accept rules: no double accept, no accept of claimed or locked", () => {
  const state = createQuestState();
  assert.equal(canAcceptQuest(sample(1), state, SAMPLE_QUESTS), true);
  state.accepted.push(1);
  assert.equal(canAcceptQuest(sample(1), state, SAMPLE_QUESTS), false);
  assert.equal(canAcceptQuest(sample(2), state, SAMPLE_QUESTS), false); // 前置未完成
  state.claimed.push(101);
  assert.equal(canAcceptQuest(sample(101), state, SAMPLE_QUESTS), false);
  assert.equal(canAcceptQuest(sample(108), state, SAMPLE_QUESTS), true); // 支线随时可接受
});

test("claim requires acceptance even when objective met", () => {
  const quest = sample(101);
  const state = createQuestState();
  state.progress.kills = 10;
  assert.equal(isQuestClaimable(quest, baseCtx(), state, SAMPLE_QUESTS), false); // 未接受
  state.accepted.push(quest.id);
  assert.equal(isQuestClaimable(quest, baseCtx(), state, SAMPLE_QUESTS), true);
});

test("progress is clamped to objective target for every kind", () => {
  const state = createQuestState();
  state.progress.kills = 999;
  assert.equal(getQuestProgress(sample(101), baseCtx(), state), 10);
  assert.equal(getQuestProgress(sample(1), baseCtx({ realm: 20 }), state), 1);
  assert.equal(getQuestProgress(sample(107), baseCtx({ treasure: 3 }), state), 1);
  assert.equal(getQuestProgress(sample(103), baseCtx(), createQuestState()), 0);
  assert.equal(getQuestProgress(sample(108), baseCtx({ spiritStone: 5000 }), state), 1000);
  assert.equal(getQuestProgress(sample(104), baseCtx({ days: 2 }), state), 2);
});

test("claimed quests stay claimed and cannot be claimed twice", () => {
  const quest = sample(101);
  const state = createQuestState();
  state.progress.kills = 10;
  state.accepted.push(quest.id);
  state.claimed.push(quest.id);
  assert.equal(getQuestStatus(quest, baseCtx(), state, SAMPLE_QUESTS), "claimed");
  assert.equal(isQuestClaimable(quest, baseCtx(), state, SAMPLE_QUESTS), false);
});

test("accepted list sorts main first and excludes claimed", () => {
  const state = createQuestState();
  state.accepted.push(104, 1, 101);
  state.claimed.push(101);
  const list = getAcceptedQuestList(state, baseCtx(), SAMPLE_QUESTS);
  assert.deepEqual(list.map((e) => e.quest.id), [1, 104]);
  assert.equal(list[0].status, "active");
});

test("getCurrentMainQuest follows claim order and ends at undefined", () => {
  const state = createQuestState();
  assert.equal(getCurrentMainQuest(state, SAMPLE_QUESTS).id, 1);
  state.claimed.push(1);
  assert.equal(getCurrentMainQuest(state, SAMPLE_QUESTS).id, 2);
  for (const quest of SAMPLE_QUESTS.filter((q) => q.type === "main")) state.claimed.push(quest.id);
  assert.equal(getCurrentMainQuest(state, SAMPLE_QUESTS), undefined);
});

test("kill_mob progress counts only matching mob and is clamped", () => {
  const quest = sample(109);
  const state = createQuestState();
  assert.equal(getQuestProgress(quest, baseCtx(), state), 0);
  state.progress.kills = 50; // 总击杀不影响指定怪物计数
  assert.equal(getQuestProgress(quest, baseCtx(), state), 0);
  state.progress.mobKills["minecraft:zombie"] = 3;
  assert.equal(getQuestProgress(quest, baseCtx(), state), 3);
  assert.equal(formatQuestProgress(quest, baseCtx(), state), "击杀僵尸 3/5");
  state.accepted.push(quest.id);
  assert.equal(isQuestClaimable(quest, baseCtx(), state, SAMPLE_QUESTS), false);
  state.progress.mobKills["minecraft:zombie"] = 99;
  assert.equal(getQuestProgress(quest, baseCtx(), state), 5);
  assert.equal(isQuestClaimable(quest, baseCtx(), state, SAMPLE_QUESTS), true);
});

test("normalizeQuestState sanitizes mobKills counters", () => {
  const state = normalizeQuestState({
    progress: { kills: 2, mobKills: { "minecraft:zombie": 4.9, "minecraft:skeleton": -3, "minecraft:creeper": "x", "": 5 } },
  }, SAMPLE_QUESTS);
  assert.deepEqual(state.progress.mobKills, { "minecraft:zombie": 4 });
  const legacy = normalizeQuestState({ progress: { kills: 2 } }, SAMPLE_QUESTS);
  assert.deepEqual(legacy.progress.mobKills, {});
});

test("exp objective reads held cultivation from context", () => {
  const quest = sample(110);
  const state = createQuestState();
  assert.equal(getQuestProgress(quest, baseCtx(), state), 0);
  assert.equal(getQuestProgress(quest, baseCtx({ exp: 7 }), state), 7);
  assert.equal(getQuestProgress(quest, baseCtx({ exp: 99 }), state), 10); // 上限截断
  assert.equal(formatQuestProgress(quest, baseCtx({ exp: 7 }), state), "修为 7/10");
  state.accepted.push(quest.id);
  assert.equal(isQuestClaimable(quest, baseCtx({ exp: 7 }), state, SAMPLE_QUESTS), false);
  assert.equal(isQuestClaimable(quest, baseCtx({ exp: 10 }), state, SAMPLE_QUESTS), true);
});

test("named kill_mob counts by nameTag key, separate from mob id", () => {
  const quest = sample(111);
  assert.equal(questMobKey(quest), "name:千年僵尸");
  assert.equal(questMobKey(sample(109)), "minecraft:zombie");
  const state = createQuestState();
  state.progress.mobKills["minecraft:zombie"] = 5; // 普通僵尸不计数
  assert.equal(getQuestProgress(quest, baseCtx(), state), 0);
  state.progress.mobKills["name:千年僵尸"] = 1;
  assert.equal(getQuestProgress(quest, baseCtx(), state), 1);
  assert.equal(formatQuestProgress(quest, baseCtx(), state), "击杀千年僵尸 1/1");
  state.accepted.push(quest.id);
  assert.equal(isQuestClaimable(quest, baseCtx(), state, SAMPLE_QUESTS), true);
});

test("repeatable quest can be re-accepted after claim", () => {
  const quest = sample(111);
  const state = createQuestState();
  state.accepted.push(quest.id);
  state.claimed.push(quest.id);
  // 领奖后服务会把可重复任务移出 claimed 并清零计数，此处模拟该终态
  state.claimed = state.claimed.filter((id) => id !== quest.id);
  state.accepted = state.accepted.filter((id) => id !== quest.id);
  delete state.progress.mobKills[questMobKey(quest)];
  assert.equal(canAcceptQuest(quest, state, SAMPLE_QUESTS), true);
  assert.equal(getQuestStatus(quest, baseCtx(), state, SAMPLE_QUESTS), "active");
  // 一次性任务领奖后仍不可再接受
  const once = sample(109);
  state.claimed.push(once.id);
  assert.equal(canAcceptQuest(once, state, SAMPLE_QUESTS), false);
});

test("quest progress, type and reward formatting", () => {
  const state = createQuestState();
  state.progress.kills = 4;
  assert.equal(formatQuestProgress(sample(101), baseCtx(), state), "击杀 4/10");
  assert.equal(formatQuestProgress(sample(104), baseCtx({ days: 3 }), state), "修道 3/3 载");
  assert.equal(formatQuestProgress(sample(3), baseCtx(), state), "尚未领悟功法");
  assert.equal(formatQuestProgress(sample(3), baseCtx({ technique: 2 }), state), "已领悟功法");
  assert.equal(formatQuestType(sample(1)), "主线");
  assert.equal(formatQuestType(sample(101)), "支线");
  assert.equal(formatQuestRewards({ exp: 100, spiritStone: 50, gold: 2 }), "修为+100  灵石+50  耀金+2");
  assert.equal(formatQuestRewards({ exp: 1, spiritStone: 1, items: [{ item: "minecraft:diamond", amount: 10, label: "钻石" }] }), "修为+1  灵石+1  钻石×10");
  assert.equal(formatQuestRewards({}), "无");
});
