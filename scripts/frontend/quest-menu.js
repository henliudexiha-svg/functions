import { ActionFormData } from "@minecraft/server-ui";
import {
  acceptQuest, claimQuestReward, getAcceptedQuests, getQuestContext,
  getQuestOverview, getQuestState,
} from "../backend/quest-service.js";
import {
  canAcceptQuest, formatQuestProgress, formatQuestRewards, formatQuestType, getQuestStatus,
} from "../backend/quest-rules.js";
import { QUESTS } from "../data/quests.js";
import { showForm } from "./form-engine.js";

/**
 * 任务系统前端表单（主菜单子入口）。
 * 主线任务完成并领奖后才解锁下一个；支线任务可同时接受多个。
 * 「已接受任务」页汇总当前进行中任务的进度；HUD 可切换任务进度面板常驻显示。
 */

const STATUS_LABELS = Object.freeze({
  locked: "§8未解锁",
  active: "§e进行中",
  claimable: "§a可领取",
  claimed: "§7已完成",
});

/**
 * @param {import("../data/quests.js").QuestDefinition} quest
 * @param {import("../backend/quest-rules.js").QuestContext} ctx
 * @param {import("../backend/quest-rules.js").QuestState} state
 * @param {import("../backend/quest-rules.js").QuestStatus} status
 */
function questButtonLabel(quest, ctx, state, status) {
  if (status === "claimed") return `§a✔ ${quest.name}§7（已完成）`;
  if (status === "locked") return `§8✖ ${quest.name}（未解锁）`;
  if (status === "claimable") return `§e★ ${quest.name}§a（可领取）`;
  if (state.accepted.includes(quest.id)) return `§f${quest.name}§7（进行中 ${formatQuestProgress(quest, ctx, state)}）`;
  return `§f${quest.name}§8（可接受）`;
}

/** 打开任务系统主界面 */
/** @param {import("@minecraft/server").Player} player */
export async function openQuestMenu(player) {
  while (player.isValid) {
    const overview = getQuestOverview(player);
    const body = [
      ...(overview.totalCount > 0 ? [
        overview.current
          ? `§6当前主线: §f${overview.current.name}§7（${overview.currentProgress}/${overview.current.objective.target}）`
          : "§6主线任务已全部完成！",
      ] : []),
      `§7已接受: §f${overview.acceptedCount} 个  §7已完成: §f${overview.claimedCount}/${overview.totalCount}`
        + (overview.claimableCount > 0 ? `  §a★ 可领取 ${overview.claimableCount} 个` : ""),
    ].join("\n");
    const form = new ActionFormData()
      .title("§d༺§f任务§b系统§d༻")
      .body(body)
      .button(`§a已接受任务（${overview.acceptedCount}）`)
      .button("§6主线任务")
      .button("§b支线任务")
      .button("§7关闭");
    const res = await showForm(player, form);
    if (!res || res.canceled || res.selection === undefined || res.selection === 3) return;
    let back;
    if (res.selection === 0) back = await openAcceptedQuests(player);
    else back = await openQuestList(player, res.selection === 1 ? "main" : "side");
    if (!back) return;
  }
}

/**
 * 已接受任务列表（主线在前，支线按接受顺序）。返回 true 表示返回任务主界面。
 * @param {import("@minecraft/server").Player} player
 */
async function openAcceptedQuests(player) {
  while (player.isValid) {
    const accepted = getAcceptedQuests(player);
    const form = new ActionFormData()
      .title("§a已接受任务")
      .body(accepted.length
        ? "§7以下是当前进行中的任务，达成目标后可领取奖励。"
        : "§7暂无已接受任务，请到主线/支线列表中接受任务。");
    for (const { quest, progress, status } of accepted) {
      const typeLabel = quest.type === "main" ? "§6主线" : "§b支线";
      form.button(status === "claimable"
        ? `${typeLabel} §e★ ${quest.name}§a（可领取）`
        : `${typeLabel} §f${quest.name}§7（${progress}/${quest.objective.target}）`);
    }
    form.button("§7返回");
    const res = await showForm(player, form);
    if (!res || res.canceled || res.selection === undefined) return false;
    if (res.selection >= accepted.length) return true;
    const back = await openQuestDetail(player, accepted[res.selection].quest);
    if (!back) return false;
  }
  return false;
}

/**
 * 任务分类列表。返回 true 表示返回任务主界面，false 表示整体退出。
 * @param {import("@minecraft/server").Player} player
 * @param {import("../data/quests.js").QuestType} type
 */
async function openQuestList(player, type) {
  while (player.isValid) {
    const state = getQuestState(player);
    const ctx = getQuestContext(player);
    const quests = QUESTS.filter((q) => q.type === type);
    const form = new ActionFormData()
      .title(type === "main" ? "§6主线任务" : "§b支线任务");
    for (const quest of quests) {
      form.button(questButtonLabel(quest, ctx, state, getQuestStatus(quest, ctx, state, QUESTS)));
    }
    form.button("§7返回");
    const res = await showForm(player, form);
    if (!res || res.canceled || res.selection === undefined) return false;
    if (res.selection >= quests.length) return true;
    const back = await openQuestDetail(player, quests[res.selection]);
    if (!back) return false;
  }
  return false;
}

/**
 * 任务详情：接受任务 / 领取奖励。返回 true 表示返回列表，false 表示整体退出。
 * @param {import("@minecraft/server").Player} player
 * @param {import("../data/quests.js").QuestDefinition} quest
 */
async function openQuestDetail(player, quest) {
  const state = getQuestState(player);
  const ctx = getQuestContext(player);
  const status = getQuestStatus(quest, ctx, state, QUESTS);
  const accepted = state.accepted.includes(quest.id);
  const acceptable = canAcceptQuest(quest, state, QUESTS);
  const statusText = status === "active" && !accepted ? "§e可接受" : STATUS_LABELS[status];
  const body = [
    `§7${quest.description}`,
    "",
    `§f任务类型: ${quest.type === "main" ? "§6主线" : "§b支线"}`,
    `§f目标进度: ${formatQuestProgress(quest, ctx, state)}`,
    `§f任务奖励: §e${formatQuestRewards(quest.rewards)}`,
    `§f当前状态: ${statusText}`,
  ].join("\n");
  const form = new ActionFormData()
    .title(`${formatQuestType(quest)}·${quest.name}`)
    .body(body);
  if (status === "claimable") form.button("§a领取奖励");
  else if (acceptable) form.button("§b接受任务");
  form.button("§7返回");
  const res = await showForm(player, form);
  if (!res || res.canceled || res.selection === undefined) return false;
  if (res.selection === 0) {
    if (status === "claimable") claimQuestReward(player, quest.id);
    else if (acceptable) acceptQuest(player, quest.id);
  }
  return true;
}
