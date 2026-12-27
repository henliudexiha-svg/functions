import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { compare, countEvent, evaluate, formatQuestRewards, formatQuestType } from "../scripts/backend/quest-rules.js";
import { mainDefinitions, normalizeObjective, sideDefinition } from "../scripts/backend/quest-schema.js";
import { DEFAULT_SIDES, MAIN_COMPONENT, SCORE_PRESETS } from "../scripts/data/quests.js";
import { currentMain, finish, migrate, newRun } from "../scripts/backend/quest-progress.js";

const side = (extra = {}) => sideDefinition({ id: 103, version: 1, name: "测试",
  objectives: [{ kind: "kill", target: 5 }], ...extra });
const chapter = (quests, chapter = 1) => ({ chapter, name: "样例", quests });
const main = (id, extra) => ({ id, name: "样例", objective: { kind: "exp", target: 10 }, ...extra });
const check = (o, ctx) => evaluate({ objectives: [normalizeObjective(o)] }, ctx).done;

test("正式主线章节留空，默认支线保留原奖励和名称匹配", () => {
  const file = JSON.parse(readFileSync(new URL("../items/quests/chapter_01.json", import.meta.url)));
  assert.deepEqual(mainDefinitions([file["minecraft:item"].components[MAIN_COMPONENT]]), []);
  const [z, boss] = DEFAULT_SIDES.map(sideDefinition);
  assert.equal(z.objectives[0].mob, "minecraft:zombie");
  assert.equal(z.objectives[0].target, 10);
  assert.equal(z.rewards.spiritStone, 1);
  assert.equal(z.rewards.items[0].amount, 10);
  assert.equal(boss.repeatable, true);
  assert.equal(boss.objectives[0].name, "千年僵尸");
});

test("旧数值类型全部转换为 score，奇物可按编号判断", () => {
  for (const [kind, [, key]] of Object.entries(SCORE_PRESETS)) {
    const o = normalizeObjective({ kind, target: 1 });
    assert.equal(o.kind, "score");
    assert.equal(o.objective, key);
    assert.equal(check(o, { score: k => k === key ? 3 : 0 }), true);
  }
  assert.equal(check({ kind: "treasure", id: 3 }, { score: () => 4 }), false);
});

test("六种比较符支持负值，缺失记分板不能通过不等或小于判断", () => {
  for (const [op, expected] of Object.entries({ ">": false, ">=": false, "=": false, "!=": true, "<": true, "<=": true })) {
    assert.equal(compare(-2, op, -1), expected);
    assert.equal(compare(undefined, op, -1), false);
  }
  assert.equal(compare(0, "=", 0), true);
});

test("功法需要完成学习并匹配编号", () => {
  const goal = { kind: "technique", id: 2 };
  for (const profile of [{ technique: 0 }, { technique: 1 }, { technique: 2, techniqueRemaining: 1 },
    { technique: 2, learningTechnique: true }]) assert.equal(check(goal, { profile }), false);
  assert.equal(check(goal, { profile: { technique: 2, techniqueRemaining: 0 } }), true);
});

test("维度、半径、标签、装备、历史完成与剧情变量", () => {
  const ctx = { dimension: "minecraft:overworld", location: { x: 3, y: 4, z: 0 },
    hasTag: t => t === "vip", variables: { path: 2 }, equipment: () => new Set(["a"]), completed: [101] };
  const o = { kind: "location", x: 0, y: 0, z: 0, radius: 5 };
  assert.equal(check(o, ctx), true);
  assert.equal(check({ ...o, dimension: "bad" }, ctx), false);
  assert.equal(check({ kind: "dimension", dimension: ctx.dimension }, ctx), true);
  assert.equal(check({ kind: "tag", tag: "vip" }, ctx), true);
  assert.equal(check({ kind: "equipment", item: "a" }, ctx), true);
  assert.equal(check({ kind: "quest", id: 101 }, ctx), true);
  assert.equal(check({ kind: "variable", variable: "path", operator: "=", target: 2 }, ctx), true);
});

test("全部模式汇总上交数量，任一模式只扣首个达成项，持有目标不扣", () => {
  const ctx = { inventory: () => new Map([["x", 5]]) };
  const goal = { kind: "submit_item", item: "x", target: 3 };
  assert.equal(evaluate({ objectives: [goal, goal] }, ctx).done, false);
  assert.equal(evaluate({ mode: "any", objectives: [goal, goal] }, ctx).submit.get("x"), 3);
  assert.equal(evaluate({ objectives: [{ ...goal, kind: "item" }] }, ctx).submit.size, 0);
});

test("击杀按实体和名称分别计数，名称优先，独立计数且封顶", () => {
  const q = side({ objectives: [{ kind: "kill", target: 2 }, { kind: "kill_mob", mob: "a", target: 4 },
    { kind: "kill_mob", name: "甲", mob: "a", target: 1 }] });
  const run = newRun(q);
  countEvent(q.objectives, run, { kind: "kill_mob", mob: "a" });
  assert.deepEqual(run.counts, [1, 1]);
  for (let i = 0; i < 3; i++) countEvent(q.objectives, run, { kind: "kill_mob", mob: "b", name: "甲" });
  assert.deepEqual(run.counts, [2, 1, 1]);
  assert.deepEqual(newRun(q).counts, []);
});

test("事件按指定物品、方块、交互对象、剧情名过滤", () => {
  for (const [kind, key] of Object.entries({ interact: "name", craft: "item", consume: "item",
    break_block: "block", place_block: "block", event: "event" })) {
    const goal = normalizeObjective({ kind, [key]: "abc", target: 2 });
    const run = { counts: [] };
    assert.equal(countEvent([goal], run, { kind, [key]: "def" }), false);
    assert.equal(countEvent([goal], run, { kind, [key]: "abc", amount: 5 }), true);
    assert.equal(run.counts[0], 2);
  }
});

test("旧档仅迁移已接支线的有效进度，不让占位主线覆盖正式编号", () => {
  const sides = new Map(DEFAULT_SIDES.map(q => [q.id, q]));
  const state = migrate({ accepted: [101, 999], claimed: [1], progress: { mobKills: {
    "minecraft:zombie": 4.9, "name:千年僵尸": 6 } } }, sides);
  assert.deepEqual(state.runs, { 101: { counts: [4], version: 1 } });
  assert.equal(state.legacyMain, true);
  assert.equal(currentMain(state, [main(1)]).id, 1);
  assert.deepEqual(migrate({ claimed: [101], accepted: [101] }, sides).runs, {});
});

test("主线按章节排序，领取后推进，新增章节能续接", () => {
  const mains = mainDefinitions([chapter([main(2)], 2), chapter([main(1)])]);
  const state = migrate(null);
  assert.equal(currentMain(state, mains).id, 1);
  finish(state, mains[0], 0);
  assert.equal(currentMain(state, mains).id, 2);
  finish(state, mains[1], 0);
  assert.equal(currentMain(state, mains), undefined);
  assert.equal(currentMain(state, [...mains, main(3)]).id, 3);
});

test("重复任务不计入一次性奖励，保留完成记录和冷却", () => {
  const state = migrate(null);
  const q = side({ repeatable: true, cooldown: 10 });
  state.runs[q.id] = newRun(q);
  finish(state, q, 5);
  assert.equal(state.cooldowns[103], 10005);
  assert.deepEqual(state.claimed, []);
  assert.deepEqual(state.completed, [103]);
  assert.deepEqual(state.runs, {});
});

test("阻止错误目标、接取条件和主线跳转", () => {
  assert.throws(() => side({ objectives: [] }));
  assert.throws(() => side({ conditions: [{ kind: "kill", target: 1 }] }));
  assert.throws(() => side({ objectives: [{ kind: "score", objective: "x", operator: "**", target: 2 }] }));
  assert.throws(() => mainDefinitions([chapter([main(101)])]));
  assert.throws(() => mainDefinitions([chapter([main(1), main(1)])]));
  assert.throws(() => mainDefinitions([chapter([main(2, { stages: [{ id: "a", type: "command", next: "bad" }] })])]));
});

test("任务类型和奖励文案", () => {
  assert.equal(formatQuestType(side()), "支线");
  assert.equal(formatQuestType(mainDefinitions([chapter([main(3)])])[0]), "主线");
  assert.equal(formatQuestRewards({}), "无");
  assert.equal(formatQuestRewards({ exp: 1, spiritStone: 2, gold: 3, attackPlus: 4 }), "修为+1  灵石+2  耀金+3  永久攻击+4");
  assert.equal(formatQuestRewards(DEFAULT_SIDES[0].rewards), "修为+1  灵石+1  钻石×10");
});
