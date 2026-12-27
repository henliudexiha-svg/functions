import { getRealm } from "../data/realms.js";

/**
 * 任务系统纯逻辑规则（无运行时依赖，可离线测试）。
 *
 * @typedef {import("../data/quests.js").QuestDefinition} QuestDefinition
 * @typedef {{
 *   accepted: number[],
 *   claimed: number[],
 *   progress: { kills: number, mobKills: Record<string, number> },
 * }} QuestState
 * @typedef {"locked" | "active" | "claimable" | "claimed"} QuestStatus
 * @typedef {{
 *   realm: number,
 *   technique: number,
 *   treasure: number,
 *   days: number,
 *   spiritStone: number,
 *   exp: number,
 * }} QuestContext
 */

/** @returns {QuestState} */
export function createQuestState() {
  return { accepted: [], claimed: [], progress: { kills: 0, mobKills: {} } };
}

/**
 * 规范化持久化的任务状态（过滤未知任务 id，保证字段类型安全）。
 * @param {unknown} raw
 * @param {readonly QuestDefinition[]} quests
 * @returns {QuestState}
 */
export function normalizeQuestState(raw, quests) {
  const state = createQuestState();
  const data = /** @type {{ accepted?: unknown, claimed?: unknown, progress?: { kills?: unknown, mobKills?: unknown } }} */ (
    raw && typeof raw === "object" ? raw : {}
  );
  const validIds = new Set(quests.map((q) => q.id));
  if (Array.isArray(data.claimed)) {
    state.claimed = [...new Set(data.claimed.filter((id) => Number.isInteger(id) && validIds.has(id)))];
  }
  if (Array.isArray(data.accepted)) {
    state.accepted = [...new Set(data.accepted.filter(
      (id) => Number.isInteger(id) && validIds.has(id) && !state.claimed.includes(id),
    ))];
  }
  const kills = Number(data.progress?.kills ?? 0);
  state.progress.kills = Number.isFinite(kills) && kills > 0 ? Math.floor(kills) : 0;
  const rawMobKills = data.progress?.mobKills;
  if (rawMobKills && typeof rawMobKills === "object") {
    for (const [mob, value] of Object.entries(rawMobKills)) {
      const n = Number(value);
      if (typeof mob === "string" && mob && Number.isFinite(n) && n > 0) state.progress.mobKills[mob] = Math.floor(n);
    }
  }
  // 旧存档迁移：无 accepted 字段时自动接受当前主线任务
  if (!Array.isArray(data.accepted)) {
    const current = getCurrentMainQuest(state, quests);
    if (current) state.accepted.push(current.id);
  }
  return state;
}

/**
 * 指定怪物任务的计数键：配置 name 时按命名牌名计数（name: 前缀），否则按实体 id。
 * @param {QuestDefinition} quest
 */
export function questMobKey(quest) {
  return quest.objective.name ? `name:${quest.objective.name}` : quest.objective.mob ?? "";
}

/**
 * 计算任务目标当前进度值（不超过 target）。
 * @param {QuestDefinition} quest
 * @param {QuestContext} ctx
 * @param {QuestState} state
 * @returns {number}
 */
export function getQuestProgress(quest, ctx, state) {
  const { kind, target } = quest.objective;
  let value = 0;
  if (kind === "realm") value = ctx.realm;
  else if (kind === "technique") value = ctx.technique > 0 ? 1 : 0;
  else if (kind === "treasure") value = ctx.treasure > 0 ? 1 : 0;
  else if (kind === "kill") value = state.progress.kills;
  else if (kind === "kill_mob") value = state.progress.mobKills[questMobKey(quest)] ?? 0;
  else if (kind === "exp") value = ctx.exp;
  else if (kind === "days") value = ctx.days;
  else if (kind === "stone") value = ctx.spiritStone;
  return Math.max(0, Math.min(target, value));
}

/**
 * 判断任务是否处于可领取奖励状态（已解锁且目标达成且未领取）。
 * @param {QuestDefinition} quest
 * @param {QuestContext} ctx
 * @param {QuestState} state
 * @param {readonly QuestDefinition[]} quests
 */
export function isQuestClaimable(quest, ctx, state, quests) {
  if (state.claimed.includes(quest.id)) return false;
  if (!state.accepted.includes(quest.id)) return false;
  if (quest.type === "main" && !isMainQuestUnlocked(quest, state, quests)) return false;
  return getQuestProgress(quest, ctx, state) >= quest.objective.target;
}

/**
 * 主线任务是否已解锁（首个主线默认解锁，其余需前一个已领奖）。
 * @param {QuestDefinition} quest
 * @param {QuestState} state
 * @param {readonly QuestDefinition[]} quests
 */
export function isMainQuestUnlocked(quest, state, quests) {
  const mains = quests.filter((q) => q.type === "main");
  const index = mains.findIndex((q) => q.id === quest.id);
  if (index <= 0) return index === 0;
  return state.claimed.includes(mains[index - 1].id);
}

/**
 * 计算任务状态。
 * @param {QuestDefinition} quest
 * @param {QuestContext} ctx
 * @param {QuestState} state
 * @param {readonly QuestDefinition[]} quests
 * @returns {QuestStatus}
 */
export function getQuestStatus(quest, ctx, state, quests) {
  if (state.claimed.includes(quest.id)) return "claimed";
  if (quest.type === "main" && !isMainQuestUnlocked(quest, state, quests)) return "locked";
  return isQuestClaimable(quest, ctx, state, quests) ? "claimable" : "active";
}

/**
 * 当前进行中的主线任务（第一个未领奖的主线；全部完成时返回 undefined）。
 * @param {QuestState} state
 * @param {readonly QuestDefinition[]} quests
 */
export function getCurrentMainQuest(state, quests) {
  return quests.find((q) => q.type === "main" && !state.claimed.includes(q.id));
}

/**
 * 渲染任务进度文案（供表单与 HUD 复用）。
 * @param {QuestDefinition} quest
 * @param {QuestContext} ctx
 * @param {QuestState} state
 */
export function formatQuestProgress(quest, ctx, state) {
  const value = getQuestProgress(quest, ctx, state);
  const { kind, target } = quest.objective;
  if (kind === "realm") return `境界 ${getRealm(ctx.realm).name}§r / 目标 ${getRealm(target).name}§r`;
  if (kind === "technique") return value >= 1 ? "已领悟功法" : "尚未领悟功法";
  if (kind === "treasure") return value >= 1 ? "已拥有奇物" : "尚未拥有奇物";
  if (kind === "days") return `修道 ${value}/${target} 载`;
  if (kind === "stone") return `灵石 ${value}/${target}`;
  if (kind === "exp") return `修为 ${value}/${target}`;
  if (kind === "kill_mob") return `击杀${quest.objective.label ?? "怪物"} ${value}/${target}`;
  return `击杀 ${value}/${target}`;
}

/**
 * 任务是否可接受（未领取、未接受；主线还需已解锁；可重复任务领奖后可再次接受）。
 * 支线可同时接受多个；主线同一时间只有一个可接受。
 * @param {QuestDefinition} quest
 * @param {QuestState} state
 * @param {readonly QuestDefinition[]} quests
 */
export function canAcceptQuest(quest, state, quests) {
  if (state.accepted.includes(quest.id)) return false;
  if (state.claimed.includes(quest.id) && !quest.repeatable) return false;
  if (quest.type === "main") return isMainQuestUnlocked(quest, state, quests);
  return true;
}

/**
 * 当前已接受且未领取的任务列表（主线在前，其余按接受顺序）。
 * @param {QuestState} state
 * @param {QuestContext} ctx
 * @param {readonly QuestDefinition[]} quests
 * @returns {Array<{ quest: QuestDefinition, progress: number, status: QuestStatus }>}
 */
export function getAcceptedQuestList(state, ctx, quests) {
  /** @type {Array<{ quest: QuestDefinition, progress: number, status: QuestStatus }>} */
  const list = [];
  for (const id of state.accepted) {
    const quest = quests.find((q) => q.id === id);
    if (!quest || state.claimed.includes(id)) continue;
    list.push({ quest, progress: getQuestProgress(quest, ctx, state), status: getQuestStatus(quest, ctx, state, quests) });
  }
  return list.sort((a, b) => (a.quest.type === b.quest.type ? 0 : a.quest.type === "main" ? -1 : 1));
}

/**
 * 任务类型文案。
 * @param {QuestDefinition} quest
 */
export function formatQuestType(quest) {
  return quest.type === "main" ? "主线" : "支线";
}

/**
 * 渲染任务奖励文案。
 * @param {QuestDefinition["rewards"]} rewards
 */
export function formatQuestRewards(rewards) {
  const parts = [];
  if (rewards.exp) parts.push(`修为+${rewards.exp}`);
  if (rewards.spiritStone) parts.push(`灵石+${rewards.spiritStone}`);
  if (rewards.gold) parts.push(`耀金+${rewards.gold}`);
  for (const entry of rewards.items ?? []) {
    parts.push(`${entry.label ?? entry.item}×${entry.amount}`);
  }
  return parts.length ? parts.join("  ") : "无";
}
