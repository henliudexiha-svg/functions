import { world } from "@minecraft/server";
import { eventBus } from "../core/event-bus.js";
import { writeMirrorScore } from "../core/storage.js";
import { getProfile, saveProfile } from "./player-state.js";
import { catalog, initQuestStore, put, resolveSide } from "./quest-store.js";
import { countEvent, evaluate } from "./quest-rules.js";
import { currentMain, finish, migrate, newRun, stageOf } from "./quest-progress.js";
import { checkRewards, context, execute, grantRewards, withSubmission } from "./quest-rewards.js";
import { driveStory, stageView } from "./quest-stages.js";

const KEY = "gold:quests_v3";
const cache = new Map();
const main = state => currentMain(state, catalog.mains);
const notice = (player, text) => eventBus.emit("ui:notice", { player, text: "§e[任务] " + text });

function summary(player, state) {
  const p = getProfile(player);
  const done = state.claimed.length + Number(Boolean(state.legacyMain));
  const current = main(state)?.id ?? 0;
  if (p.questDone !== done || p.questCurrent !== current) {
    p.questDone = done;
    p.questCurrent = current;
    saveProfile(player, p);
  }
  writeMirrorScore(player, "rw", done);
  writeMirrorScore(player, "rwa", current);
}

function save(player, state) {
  try { put(player, KEY, state); }
  catch (error) {
    cache.delete(player.id);
    throw error;
  }
}

function start(player, state, q) {
  state.runs[q.id] = newRun(q);
  state.paused = state.paused.filter(id => id !== q.id);
  save(player, state);
  execute(player, q.onAccept);
  eventBus.emit("quest:accepted", { player, quest: q });
}

export function getQuestState(player) {
  const entry = cache.get(player.id);
  if (!catalog.revision && !catalog.error) throw new Error("任务数据尚未载入");
  if (catalog.error) throw new Error(catalog.error);
  if (entry?.revision === catalog.revision) return entry.state;
  const raw = entry ? undefined : player.getDynamicProperty(KEY);
  const state = entry?.state ?? (raw === undefined
    ? migrate(JSON.parse(player.getDynamicProperty("gold:quests_v2") ?? "null"), catalog.sides)
    : JSON.parse(raw));
  if (!state?.runs || !Array.isArray(state.claimed) || !Array.isArray(state.completed)) {
    throw new Error("任务存档异常，已保留原记录");
  }
  let changed = !entry && raw === undefined;
  for (const id of Object.keys(state.runs).map(Number)) {
    if (id >= 101 && id <= 999999 && !catalog.sides.has(id)) {
      changed = true;
      delete state.runs[id];
      state.hidden = state.hidden.filter(n => n !== id);
    }
  }
  if (changed) save(player, state);
  cache.set(player.id, { state, revision: catalog.revision });
  const q = main(state);
  if (q && !state.runs[q.id]) start(player, state, q);
  summary(player, state);
  return state;
}

function active(state) {
  const current = main(state);
  const list = current ? [current] : [];
  for (const [id, run] of Object.entries(state.runs)) {
    const q = resolveSide(Number(id), run.version);
    if (q) list.push(q);
  }
  return list;
}

function blocked(q, state, ctx) {
  if (q.type === "main") return "请先完成前置主线";
  if (!q.published) return "已下架";
  const remaining = Math.ceil(((state.cooldowns[q.id] ?? 0) - Date.now()) / 1000);
  if (remaining > 0) return "冷却剩余 " + remaining + " 秒";
  const missing = evaluate({ objectives: q.conditions }, ctx).rows.filter(r => !r.done);
  return missing.length ? "接取条件：" + missing.map(r => r.text).join("、") : "";
}

function view(q, state, ctx) {
  const run = state.runs[q.id];
  const tracked = !state.hidden.includes(q.id);
  if (state.claimed.includes(q.id)) return { quest: q, status: "claimed", summary: "已完成" };
  if (!run || (q.type === "main" && q !== main(state))) {
    const reason = blocked(q, state, ctx);
    return { quest: q, status: reason ? "locked" : "available", summary: reason || "可接取" };
  }
  const result = q.type === "main" ? stageView(q, run, ctx) : evaluate(q, ctx, run.counts);
  return { ...result, quest: q, tracked, status: result.done ? "claimable" : "active" };
}

export function getAcceptedQuests(player) {
  const state = getQuestState(player), ctx = context(player, state);
  return active(state).map(q => view(q, state, ctx));
}

export function questList(player, type) {
  const state = getQuestState(player), ctx = context(player, state);
  const list = type === "main" ? catalog.mains : [...catalog.sides.values()]
    .filter(q => q.published || state.runs[q.id] || state.completed.includes(q.id))
    .map(q => resolveSide(q.id, state.runs[q.id]?.version));
  return list.map(q => ({ ...view(q, state, ctx), completed: state.completed.includes(q.id) }));
}

export function getQuestOverview(player, accepted = getAcceptedQuests(player)) {
  const state = getQuestState(player);
  const current = main(state);
  return {
    current, currentProgress: current ? accepted[0]?.summary : "",
    mainCount: catalog.mains.length, mainDone: catalog.mains.filter(q => state.claimed.includes(q.id)).length,
    acceptedCount: accepted.length, claimableCount: accepted.filter(v => v.done).length,
    claimedCount: state.claimed.length + Number(Boolean(state.legacyMain)),
  };
}

export function acceptQuest(player, id, expected) {
  const state = getQuestState(player);
  const q = catalog.sides.get(id);
  if (!q || (expected !== undefined && expected !== q.version)) return notice(player, "任务已更新，请重新打开");
  const v = view(q, state, context(player, state));
  if (v.status !== "available") return notice(player, v.summary);
  start(player, state, q);
  return true;
}

export function abandonQuest(player, id) {
  const state = getQuestState(player);
  if (!catalog.sides.has(id) || !state.runs[id]) return false;
  delete state.runs[id];
  state.hidden = state.hidden.filter(n => n !== id);
  if (!state.paused.includes(id)) state.paused.push(id);
  save(player, state);
  return true;
}

export function toggleTracking(player, id) {
  const state = getQuestState(player);
  if (!state.runs[id]) return;
  state.hidden = state.hidden.includes(id) ? state.hidden.filter(n => n !== id) : [...state.hidden, id];
  save(player, state);
}

function complete(player, state, q) {
  const run = state.runs[q.id];
  if (run.completed) return;
  run.completed = true;
  save(player, state);
  execute(player, q.onComplete);
}

export function claimQuestReward(player, id) {
  const state = getQuestState(player);
  const q = active(state).find(q => q.id === id);
  if (!q || !view(q, state, context(player, state)).done) return notice(player, "任务未接取或目标未达成");
  checkRewards(q.rewards);
  complete(player, state, q);
  const result = view(q, state, context(player, state));
  if (!result.done) return notice(player, "目标已变化，请重新确认");
  withSubmission(player, result.submit, () => {
    finish(state, q, Date.now());
    save(player, state);
  });
  grantRewards(player, q.rewards);
  execute(player, q.onClaim);
  eventBus.emit("quest:claimed", { player, quest: q, rewards: q.rewards });
  if (q.type === "main" && main(state)) {
    const next = main(state);
    eventBus.emit("quest:unlocked", { player, quest: next });
    if (!state.runs[next.id]) start(player, state, next);
  }
  summary(player, state);
  return true;
}

export function continueQuest(player, id, input) {
  const state = getQuestState(player), q = main(state);
  if (!q || q.id !== id || state.runs[id].stage !== input.stage) return;
  driveStory(player, state, q, () => save(player, state), input);
}

export function recordQuestEvent(player, event) {
  if (!player?.isValid || player.typeId !== "minecraft:player") return;
  const state = getQuestState(player);
  let changed = false;
  for (const q of active(state)) {
    const run = state.runs[q.id];
    const goals = q.type === "side" ? q.objectives : stageOf(q, run)?.objectives;
    if (goals && countEvent(goals, run, event)) changed = true;
  }
  if (changed) save(player, state);
}

export function tickQuests(player) {
  const state = getQuestState(player);
  for (const q of catalog.automatic) {
    if (!state.runs[q.id] && !state.paused.includes(q.id)
        && !state.claimed.includes(q.id) && !blocked(q, state, context(player, state))) start(player, state, q);
  }
  recordQuestEvent(player, { kind: "online_time" });
  const current = main(state);
  if (current) driveStory(player, state, current, () => save(player, state));
  for (const v of getAcceptedQuests(player)) if (v.done) complete(player, state, v.quest);
}

export function resetQuests(player) {
  if (catalog.error) throw new Error(catalog.error);
  cache.delete(player.id);
  save(player, migrate(null, catalog.sides));
  getQuestState(player);
}

export function unloadQuestState(id) {
  cache.delete(id);
}

export function initQuestService() {
  initQuestStore();
  eventBus.on("quest:changed", () => {
    for (const p of world.getPlayers()) getQuestState(p);
  });
  eventBus.on("player:profileRestored", ({ player }) => summary(player, getQuestState(player)));
  eventBus.on("mob:killed", ({ killer, mob, name }) =>
    recordQuestEvent(killer, { kind: "kill_mob", mob, name }));
  eventBus.on("combat:damage", ({ player, amount }) => recordQuestEvent(player, { kind: "damage", amount }));
  eventBus.on("craft:produced", ({ player, item, amount }) => recordQuestEvent(player, { kind: "craft", item, amount }));
  world.afterEvents.playerBreakBlock.subscribe(({ player, brokenBlockPermutation }) =>
    recordQuestEvent(player, { kind: "break_block", block: brokenBlockPermutation.type.id }));
  world.afterEvents.playerPlaceBlock.subscribe(({ player, block }) =>
    recordQuestEvent(player, { kind: "place_block", block: block.typeId }));
  world.afterEvents.itemCompleteUse.subscribe(({ source, itemStack }) =>
    recordQuestEvent(source, { kind: "consume", item: itemStack.typeId }));
  world.afterEvents.playerInteractWithEntity.subscribe(({ player, target }) =>
    recordQuestEvent(player, { kind: "interact", name: target.nameTag, mob: target.typeId }));
}
