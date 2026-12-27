import { world } from "@minecraft/server";
import { eventBus } from "../core/event-bus.js";
import { outputQuality, stackName } from "./crafting-outputs.js";
import { makeOutput, readQuality } from "./item-quality.js";
import { getProfile, saveProfile } from "./player-state.js";
import { advanceProgress, animationsFor, qualityDistribution, rollBatch } from "./crafting-rules.js";
import { blockAt, loadSamples } from "./crafting-templates.js";
import { consume, planDrops } from "./crafting-items.js";
import { serial } from "./crafting-store.js";

// 只操作明确启用且开始时未充能的预置锚。外部改变方块或电量后放弃联动。
function setCharge(work, previous, charge) {
  try {
    const block = blockAt({ ...work, y: work.y + 1 });
    const key = "respawn_anchor_charge";
    if (block.typeId !== "minecraft:respawn_anchor" || block.permutation.getState(key) !== previous) return;
    if (previous !== charge) block.setPermutation(block.permutation.withState(key, charge));
    return charge;
  } catch (error) {
    console.warn("[合成] 重生锚 " + JSON.stringify(work) + " " + error);
    return previous;
  }
}

export function startBatch(store, state, player, view, work) {
  const { recipe, grid, count, level, chance, refs } = view;
  const { config, version, baseDefense } = store.live;
  const samples = loadSamples(refs, config.restore);
  const types = [...new Set(Object.keys(refs.success.codes ?? {}).map(slot => samples.success[slot].typeId))];
  const power = recipe.scaleQuality ? level / recipe.recipeLevel : 1;
  const tables = types.map(item => {
    const { definition, tiers } = outputQuality(item, config, baseDefense);
    const table = qualityDistribution(tiers, power, definition.fields);
    if (!table.length) throw new Error("品质档位缺失，请重新发布 " + item);
    return table.map(({ cumulative }) => ({ cumulative }));
  });
  const batch = {
    id: serial(), owner: player.id, name: player.name, phase: "prepare", age: 0,
    level, version, recipe, refs, restore: config.restore, types, tables,
    animations: animationsFor(recipe.animations), count, chance, mana: state.mana,
    cost: grid.map(s => s && [s.typeId, s.nameTag, s.amount * count]),
  };
  if (recipe.useAnchor && batch.animations.process?.charges) {
    batch.charge = setCharge(state.work, 0, 0);
  }
  store.save({ ...state, batch });
  const error = consume(work.container, work.slots, grid, count);
  if (error) {
    store.save(state);
    throw new Error("扣料已回滚 " + error);
  }
  store.save({ work: state.work, mana: 0, batch: { ...batch, phase: "process" } });
}

function creditXp(player, b) {
  const profile = getProfile(player);
  const key = "craft/" + b.recipe.progress;
  const current = profile.crafts?.[key];
  if (current?.batchId === b.id) return;
  const next = advanceProgress(current, b.recipe.levels, b.result.xp);
  const crafts = { ...profile.crafts, [key]: { ...next, batchId: b.id } };
  saveProfile(player, { ...profile, crafts });
  profile.crafts = crafts;
}

// 每个外部调用前持久化具体游标。若中途重启，保留现场供 OP 核对，不重放。
export function stepBatch(store, state, players, budget) {
  const { work } = state;
  let b = state.batch;
  const save = changes => {
    b = { ...b, ...changes };
    store.save({ work, mana: 0, batch: b });
  };
  const player = players.get(b.owner);
  if (b.pending === "xp" && player &&
      getProfile(player).crafts?.["craft/" + b.recipe.progress]?.batchId === b.id) {
    save({ pending: null, credit: "paid" });
  }
  if (b.phase === "prepare" || b.pending) return;
  const dimension = world.getDimension(work.dimension);
  if (b.phase === "process") {
    const animation = b.animations.process;
    if (animation && b.age < animation.duration) {
      save({ age: b.age + 1 });
      const charge = animation.charges?.[b.age];
      if (charge !== undefined && b.charge !== undefined && dimension.isChunkLoaded(work)) {
        save({ charge: setCharge(work, b.charge, charge) });
      }
      eventBus.emit("craft:frame", { work, animation, tick: b.age, budget });
      if (b.age < animation.duration) return;
    }
    const result = rollBatch(b);
    save({ phase: "rewards", result, credit: player ? "eligible" : "offline",
      commandIndex: 0, failed: [], spawned: 0 });
  }
  if (b.credit === "eligible") {
    if (!player) return;
    save({ pending: "xp" });
    creditXp(player, b);
    save({ pending: null, credit: "paid" });
  }
  const { wins, losses, commands } = b.result;
  if (!dimension.isChunkLoaded(work)) return;
  if (b.charge) save({ charge: setCharge(work, b.charge, 0) });
  if (player && b.commandIndex < commands.length && budget.commands > 0) {
    const [part, won, index] = commands[b.commandIndex];
    const { command } = (won ? b.recipe.success : b.recipe.failure).commands[index];
    budget.commands--;
    save({ pending: "command/" + b.commandIndex });
    let failed = b.failed;
    try {
      const pos = [work.x + 0.5, work.y, work.z + 0.5].join(" ");
      const context = "execute in " + work.dimension.slice(10) + " positioned " + pos + " run ";
      if (!player.runCommand(context + command.trim().replace(/^\//, "")).successCount) throw new Error("未执行");
    } catch (error) {
      failed = [...failed, part];
      console.warn("[合成] 批次 " + b.id + " 第 " + (part + 1) + " 份命令失败 " + error);
    }
    save({ commandIndex: b.commandIndex + 1, pending: null, failed });
  }
  if (budget.drops > 0 && (!b.drops || b.drops.length)) {
    const samples = loadSamples(b.refs, b.restore);
    if (!b.drops) save({ drops: planDrops(samples, b.result, b.types, b.refs.success.codes) });
    if (b.drops.length) {
      const [g, ...rest] = b.drops;
      const sample = samples[g.side][g.slot];
      const amount = Math.min(g.amount, sample.maxAmount);
      const stack = makeOutput(sample, g.code, amount);
      if (amount < g.amount) rest.unshift({ ...g, amount: g.amount - amount });
      const products = [...(b.products ?? [])];
      const quality = g.code && readQuality(stack)?.name;
      const label = ((quality ? quality + " " : "") + stackName(stack)).slice(0, 40);
      const index = products.findIndex(([name]) => name === label);
      const moreProducts = b.moreProducts || (index < 0 && products.length >= 5);
      if (index >= 0) products[index] = [label, products[index][1] + amount];
      else if (products.length < 5) products.push([label, amount]);
      budget.drops--;
      save({ pending: "drop/" + b.spawned });
      dimension.spawnItem(stack, { x: work.x + 0.5, y: work.y + (b.charge === undefined ? 1.15 : 2.15), z: work.z + 0.5 });
      save({ drops: rest, products, moreProducts, spawned: b.spawned + 1, pending: null });
      if (player && g.side === "success") eventBus.emit("craft:produced", { player, item: stack.typeId, amount });
    }
  }
  if (b.drops?.length === 0 && b.commandIndex === commands.length) {
    store.finish({ work, batch: b });
    if (!b.notified) eventBus.emit("craft:result", { work, player, animations: b.animations, wins, losses,
      xp: b.credit === "paid" ? b.result.xp : 0, category: b.recipe.category, products: b.products, moreProducts: b.moreProducts, budget });
  }
}
