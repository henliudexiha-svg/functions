import { test } from "node:test";
import assert from "node:assert/strict";
import { CRAFT_DEFAULTS, TEST_RECIPE, ratesFor } from "../scripts/data/crafting.js";
import {
  advanceProgress, guideGrid, indexConfig, matchGrid, preview, qualityDistribution, rollBatch,
} from "../scripts/backend/crafting-rules.js";
import { consume, planDrops } from "../scripts/backend/crafting-items.js";

const position = x => ({ dimension: "minecraft:overworld", x, y: 1, z: 0 });
const recipe = { ...TEST_RECIPE, id: "A", name: "丹", material: position(10), failed: position(11) };
const station = { id: "青铜台", enabled: true, recipeIds: ["A"], bonus: 20, efficiency: 1,
  positions: [1, 3].map(x => ({ work: position(x), stand: position(x + 1) })) };
const config = { ...CRAFT_DEFAULTS, restore: position(12), stations: [station], recipes: [recipe] };
const item = (typeId, amount, nameTag) => ({ typeId, amount, nameTag, clone() { return { ...this }; } });
const grid = (a, b, c) => [item("a", a), item("b", b, "叶"), null, null, item("c", c), null, null, null, null];
const template = grid(2, 1, 3);
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, a + " vs " + b);

test("站位索引、重复坐标、无效引用与命令池上限", () => {
  assert.equal(indexConfig(config).stands.size, 2);
  const bad = s => indexConfig({ ...config, stations: [{ ...station, ...s }] });
  assert.throws(() => bad({ recipeIds: ["B"] }), /缺少配方 B/);
  const [first, second] = station.positions;
  for (const k of ["work", "stand"]) assert.throws(() =>
    bad({ positions: [first, { ...second, [k]: first[k] }] }), /重复/);
  const commands = [60, 40.01].map(chance => ({ chance, name: "事件", command: "say hi" }));
  assert.throws(() => indexConfig({ ...config, recipes: [{ ...recipe, success: { xp: 0, commands } }] }), /超过/);
});

test("九格匹配只比较 ID、名称状态、位置、数量，错误和歧义一律阻止", () => {
  const match = slots => matchGrid(slots, [recipe], () => template);
  const slots = grid(20, 7, 30);
  slots[0].lore = ["不参与"];
  assert.equal(match(slots).count, 7);
  for (const [index, stack] of [[0, item("wrong", 5)], [0, item("a", 5, "a")],
    [1, item("b", 7)], [1, item("b", 7, "草")], [2, item("a", 1)], [4, item("c", 2)]]) {
    assert.ok(match(slots.with(index, stack)).error);
  }
  assert.match(matchGrid(slots, [recipe, { ...recipe, id: "B" }], () => template).error, /A、B/);
  assert.throws(() => matchGrid(slots, [recipe], () => Array(9)), /无效材料/);
  assert.throws(() => matchGrid(slots, [recipe], () => { throw new Error("区块"); }), /区块/);
  assert.ok(matchGrid(Array(9), [recipe], assert.fail).empty);
});

test("原槽余料保留，写到第二格失败时回滚第一格", () => {
  const slots = grid(20, 7, 30);
  slots[0].lore = "原始";
  const live = slots.slice();
  let fail = true;
  const container = { getItem: i => live[i], setItem(i, s) {
    if (i === 1 && fail) { fail = false; throw new Error("写入失败"); }
    live[i] = s;
  } };
  assert.match(consume(container, slots, template, 7), /失败/);
  assert.deepEqual(live, slots);
  consume(container, slots, template, 7);
  assert.deepEqual([live[0].amount, live[1], live[4].amount, live[0].lore], [6, undefined, 9, "原始"]);
});

test("50% 门槛使用原始数值，先限标准概率再算两段倍率", () => {
  const odds = (mana, n = 7) => preview(recipe, station, 1, n, mana);
  assert.ok(odds(349.99999).gap > 0);
  assert.equal(odds(350).gap, 0);
  assert.equal(odds(700, 14).ratio, 0.5);
  assert.equal(odds(700, 15).gap, 50);
  for (const [mana, rate] of [[350, 18], [525, 25.46], [700, 36], [1400, 45.43], [2100, 52.74], [30000, 90]]) near(odds(mana).chance, rate);
  assert.equal(preview({ ...recipe, rates: [80] }, { bonus: 50 }, 1, 1, 50).chance, 50);
  assert.ok(preview(recipe, station, 0, 1, 50).error);
});

test("品质累计分布、互斥命令、逐份经验和连续升级", () => {
  const tiers = [60, 30, 10].map((weight, i) => ({ weight, id: String(i), name: "品", multiplier: 1, defense: true }));
  assert.deepEqual(qualityDistribution(tiers, 1).map(t => t.cumulative), [0.6, 0.9, 1]);
  assert.deepEqual(qualityDistribution(tiers, 2).map(t => t.cumulative), [0.36, 0.81, 1]);
  assert.throws(() => qualityDistribution([{ ...tiers[0], weight: 0 }], 1));
  const random = [0, 0.9, 0.99, 0.22, 0.9, 0.1, 0.2, 0.1, 0.25];
  const r = rollBatch({ recipe: { success: { xp: [2, 5], commands: [{ chance: 20 }, { chance: 5 }] },
    failure: { xp: 1, commands: [] } }, count: 3, chance: 50, tiers: qualityDistribution(tiers, 2) }, () => random.shift());
  assert.deepEqual(r, { wins: 2, losses: 1, qualities: [2, 0], commands: [[0, true, 1]], xp: 8 });
  assert.deepEqual(advanceProgress(undefined, [2, 5], r.xp), { level: 3, exp: 1 });
});

test("七份三成四败，按样品归组且不合并不同元数据", () => {
  const sample = (typeId, tag = "") => ({ typeId, amount: 1, maxAmount: 64, tag, isStackableWith(s) { return s.tag === this.tag; } });
  const samples = { success: [sample("丹"), sample("丹"), sample("瓶")], failure: [sample("灰")] };
  const draws = [0, 0.2, 0.9, 0.8, 0.1, 0.5, 0.7];
  const result = rollBatch({ recipe: { ...recipe, success: { xp: 2, commands: [] } }, count: 7, chance: 50, tiers: [] }, () => draws.shift());
  assert.deepEqual(planDrops(samples, result).map(g => g.amount), [6, 3, 4]);
  samples.success[1].tag = "改名";
  assert.deepEqual(planDrops(samples, result).map(g => g.amount), [3, 3, 3, 4]);
});

test("摆料引导优先图鉴选择，其次匹配度，错位、缺料和多余格单独标记", () => {
  const second = { ...recipe, id: "B", material: position(15) };
  const read = p => p.x === 10 ? template : [item("z", 1), ...Array(8)];
  const slots = [item("a", 1), item("b", 1, "叶"), item("c", 2), null, item("d", 1), ...Array(4)];
  const auto = guideGrid(slots, [second, recipe], read);
  assert.equal(auto.recipe, recipe);
  assert.deepEqual(auto.cells.slice(0, 5), ["short", "ok", "extra", "empty", "wrong"]);
  assert.equal(guideGrid(slots, [recipe, second], read, second.id).recipe, second);
  assert.equal(guideGrid([], [recipe], read).cells[4], "missing");
  assert.ok(matchGrid(slots, [recipe, second], read).error);
});

test("简单成功率随工艺升级封顶，工艺经验表必须一致", () => {
  assert.deepEqual(ratesFor({ base: 55, step: 10, cap: 70 }, recipe.levels), [55, 65, 70]);
  assert.throws(() => ratesFor({ base: 80, step: 10, cap: 70 }, recipe.levels), /上限/);
  assert.throws(() => indexConfig({ ...config, recipes: [{ ...recipe, levels: [5] }] }), /工艺/);
  assert.ok(indexConfig({ ...config, stations: [{ ...station, positions: [], recipeIds: [] }] }));
});
