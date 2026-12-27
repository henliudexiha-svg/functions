import { ItemStack, ItemTypes } from "@minecraft/server";
import { eventBus } from "../core/event-bus.js";
import { readJsonProperty, writeJsonProperty, writeMirrorScore } from "../core/storage.js";
import { spawnItemStacks } from "./item-drops.js";
import { QUESTS, getQuest } from "../data/quests.js";
import { grantCultivation, grantCurrency } from "./cultivation-service.js";
import { getProfile, saveProfile } from "./player-state.js";
import {
  canAcceptQuest, createQuestState, formatQuestProgress, getAcceptedQuestList,
  getCurrentMainQuest, getQuestProgress, getQuestStatus, isQuestClaimable, normalizeQuestState, questMobKey,
} from "./quest-rules.js";

/**
 * 任务系统后端领域服务。
 * 真值存储在 Player DynamicProperty（gold:quests_v2）；
 * 主线任务完成并领奖后自动解锁并接受下一个；支线任务可同时接受多个。
 * 档案 questDone/questCurrent 仅作兼容摘要，单向镜像到旧计分板 rw/rwa 供外部剧情只读。
 *
 * @typedef {import("./quest-rules.js").QuestState} QuestState
 * @typedef {import("./quest-rules.js").QuestContext} QuestContext
 */

const QUEST_KEY = "gold:quests_v2";

/** @type {Map<string, QuestState>} */
const cache = new Map();

/**
 * 读取或初始化玩家任务状态。
 * @param {import("@minecraft/server").Player} player
 * @returns {QuestState}
 */
export function getQuestState(player) {
  let state = cache.get(player.id);
  if (state) return state;
  state = normalizeQuestState(readJsonProperty(player, QUEST_KEY, null), QUESTS);
  cache.set(player.id, state);
  syncQuestSummary(player, state);
  return state;
}

/**
 * 持久化任务状态并同步兼容摘要。
 * @param {import("@minecraft/server").Player} player
 * @param {QuestState} [state]
 */
export function saveQuestState(player, state = getQuestState(player)) {
  writeJsonProperty(player, QUEST_KEY, state);
  syncQuestSummary(player, state);
}

/**
 * 从玩家档案提取任务判定上下文。
 * @param {import("@minecraft/server").Player} player
 * @returns {QuestContext}
 */
export function getQuestContext(player) {
  const profile = getProfile(player);
  return {
    realm: profile.realm,
    technique: profile.technique,
    treasure: profile.treasure,
    days: profile.days,
    spiritStone: profile.spiritStone,
    exp: profile.exp,
  };
}

/**
 * 同步档案摘要字段并单向镜像到旧计分板（仅兼容外部剧情，不作为真值）。
 * @param {import("@minecraft/server").Player} player
 * @param {QuestState} state
 */
function syncQuestSummary(player, state) {
  const profile = getProfile(player);
  const questDone = state.claimed.length;
  const current = getCurrentMainQuest(state, QUESTS);
  const questCurrent = current ? current.id : 0;
  if (profile.questDone !== questDone || profile.questCurrent !== questCurrent) {
    profile.questDone = questDone;
    profile.questCurrent = questCurrent;
    saveProfile(player, profile);
  }
  writeMirrorScore(player, "rw", questDone);
  writeMirrorScore(player, "rwa", questCurrent);
}

/**
 * 接受任务（支线可同时接受多个；主线仅当前解锁章节可接受）。
 * @param {import("@minecraft/server").Player} player
 * @param {number} questId
 */
export function acceptQuest(player, questId) {
  const quest = getQuest(questId);
  if (!quest) return false;
  const state = getQuestState(player);
  if (!canAcceptQuest(quest, state, QUESTS)) {
    eventBus.emit("ui:notice", {
      player,
      text: state.claimed.includes(quest.id)
        ? `§7[任务] 【${quest.name}】已完成，无需再接受。`
        : state.accepted.includes(quest.id)
          ? `§7[任务] 【${quest.name}】已在进行中。`
          : `§e[任务] 【${quest.name}】尚未解锁，请先完成前置主线任务。`,
    });
    return false;
  }
  state.accepted.push(quest.id);
  saveQuestState(player, state);
  eventBus.emit("quest:accepted", { player, quest });
  return true;
}

/**
 * 发放任务物品奖励（优先进背包，放不下掉落脚边）。
 * @param {import("@minecraft/server").Player} player
 * @param {import("../data/quests.js").QuestDefinition} quest
 */
function grantQuestItems(player, quest) {
  const entries = quest.rewards.items ?? [];
  if (!entries.length) return;
  const inv = player.getComponent("minecraft:inventory")?.container;
  for (const entry of entries) {
    const itemType = ItemTypes.get(entry.item);
    if (!itemType || entry.amount <= 0) continue;
    const leftover = inv ? inv.addItem(new ItemStack(itemType, entry.amount)) : undefined;
    const dropAmount = leftover ? leftover.amount : (inv ? 0 : entry.amount);
    if (dropAmount > 0) {
      const { x, y, z } = player.location;
      spawnItemStacks(player.dimension, { x, y: y + 0.5, z }, itemType, dropAmount);
    }
  }
}

/**
 * 领取任务奖励（需已接受且达成目标）。
 * @param {import("@minecraft/server").Player} player
 * @param {number} questId
 */
export function claimQuestReward(player, questId) {
  const quest = getQuest(questId);
  if (!quest) return false;
  const state = getQuestState(player);
  const ctx = getQuestContext(player);
  if (!isQuestClaimable(quest, ctx, state, QUESTS)) {
    const status = getQuestStatus(quest, ctx, state, QUESTS);
    eventBus.emit("ui:notice", {
      player,
      text: status === "claimed"
        ? `§7[任务] 【${quest.name}】奖励已领取过了。`
        : !state.accepted.includes(quest.id)
          ? `§e[任务] 请先接受【${quest.name}】，达成目标后才能领取奖励。`
          : status === "locked"
            ? `§e[任务] 【${quest.name}】尚未解锁，请先完成前置主线任务。`
            : `§e[任务] 【${quest.name}】尚未达成：${formatQuestProgress(quest, ctx, state)}`,
    });
    return false;
  }

  state.claimed.push(quest.id);
  state.accepted = state.accepted.filter((id) => id !== quest.id);
  if (quest.repeatable) {
    // 可重复任务：领奖后回到可接受状态，自身进度计数清零重新累计
    state.claimed = state.claimed.filter((id) => id !== quest.id);
    if (quest.objective.kind === "kill") state.progress.kills = 0;
    else if (quest.objective.kind === "kill_mob") delete state.progress.mobKills[questMobKey(quest)];
  }
  saveQuestState(player, state);
  if (quest.rewards.spiritStone) grantCurrency(player, "spiritStone", quest.rewards.spiritStone);
  if (quest.rewards.gold) grantCurrency(player, "gold", quest.rewards.gold);
  if (quest.rewards.exp) grantCultivation(player, quest.rewards.exp, true);
  grantQuestItems(player, quest);
  eventBus.emit("quest:claimed", { player, quest, rewards: quest.rewards });

  // 主线完成并领奖后，自动解锁并接受下一个主线
  if (quest.type === "main") {
    const next = getCurrentMainQuest(state, QUESTS);
    if (next && !state.accepted.includes(next.id)) {
      state.accepted.push(next.id);
      saveQuestState(player, state);
      eventBus.emit("quest:unlocked", { player, quest: next });
      eventBus.emit("quest:accepted", { player, quest: next });
    }
  }
  return true;
}

/**
 * 当前已接受且未领取的任务列表（供任务界面与 HUD 任务进度面板展示）。
 * @param {import("@minecraft/server").Player} player
 */
export function getAcceptedQuests(player) {
  return getAcceptedQuestList(getQuestState(player), getQuestContext(player), QUESTS);
}

/**
 * 记录一次怪物击杀（仅玩家击杀计数；同时按实体 id 与命名牌名累计）。
 * @param {import("@minecraft/server").Player} player
 * @param {string} [mobTypeId] 被击杀怪物的实体 id
 * @param {string} [mobName] 被击杀怪物的命名牌名（无则为空）
 */
export function recordQuestKill(player, mobTypeId, mobName) {
  if (!player?.isValid) return;
  const state = getQuestState(player);
  state.progress.kills += 1;
  if (mobTypeId) state.progress.mobKills[mobTypeId] = (state.progress.mobKills[mobTypeId] ?? 0) + 1;
  if (mobName) {
    const key = `name:${mobName}`;
    state.progress.mobKills[key] = (state.progress.mobKills[key] ?? 0) + 1;
  }
  saveQuestState(player, state);
}

/**
 * 重置玩家任务进度（档案重置时联动）。
 * @param {import("@minecraft/server").Player} player
 */
export function resetQuests(player) {
  const state = createQuestState();
  cache.set(player.id, state);
  saveQuestState(player, state);
}

/** @param {string} playerId */
export function unloadQuestState(playerId) {
  cache.delete(playerId);
}

/** 初始化任务事件监听 */
export function initQuestService() {
  eventBus.on("mob:killed", ({ killer, entity }) => {
    if (killer?.isValid && killer.typeId === "minecraft:player") recordQuestKill(killer, entity?.typeId, entity?.nameTag);
  });

  eventBus.on("player:profileRestored", ({ player }) => {
    if (player?.isValid) resetQuests(player);
  });
}

/**
 * 汇总任务概览（供主菜单与 HUD 展示）。
 * @param {import("@minecraft/server").Player} player
 */
export function getQuestOverview(player) {
  const state = getQuestState(player);
  const ctx = getQuestContext(player);
  const current = getCurrentMainQuest(state, QUESTS);
  return {
    current,
    currentProgress: current ? getQuestProgress(current, ctx, state) : 0,
    acceptedCount: getAcceptedQuestList(state, ctx, QUESTS).length,
    claimableCount: QUESTS.filter((q) => isQuestClaimable(q, ctx, state, QUESTS)).length,
    claimedCount: state.claimed.length,
    totalCount: QUESTS.length,
  };
}
