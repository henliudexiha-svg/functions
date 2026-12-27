import { craftHud } from "./crafting-view.js";
import { world } from "@minecraft/server";
import { getTrialState } from "../backend/cultivation-service.js";
import { getComputedStats, getProfile } from "../backend/player-state.js";
import { getAcceptedQuests, getQuestOverview } from "../backend/quest-service.js";
import { formatTechniqueLabel, getTechnique } from "../backend/technique-service.js";
import { renderLines } from "../core/template.js";
import { getRealm } from "../data/realms.js";
import { formatTreasureLabel } from "../data/treasures.js";
import { isPlayerInitialized } from "./unified-menu.js";

/**
 * 统一 HUD 面板管理器（优先级仲裁器 + 声明式模板渲染）。
 * 彻底替代 16.7KB 的 xqcd.mcfunction 和分散的 ActionBar 写入。
 *
 * 优先级（由高到低）：
 * 1. 临时提示（灵力/弹药不足）
 * 2. 雷劫试炼判定条
 * 3. 合成站位
 * 4. USF 打怪血条（短暂覆盖，仅在 hudMode === "none" 时展示）
 * 5. 功法领悟进度（当 hudMode === "none" 且正在领悟）
 * 6. 玩家所选面板（personal / combat / status）
 */

export const HURT_STYLE_KEY = "gold:usf_hurt_style";

/** @type {Map<string, { text: string, expiresAt: number }>} */
const transientHints = new Map();

/** @param {number} base @param {number} bonus */
function fmtBonus(base, bonus) {
  if (!bonus) return String(base);
  const color = bonus > 0 ? "§a" : "§c";
  return `${base}${color}(${bonus > 0 ? "+" : ""}${bonus})§f`;
}

/** 服用提示只列出本次涉及的药效，面板展示全部仍在生效的恢复药效。 */
export function formatRecovery(buffs) {
  const lines = [];
  for (const kind of ["healthRegen", "manaRegen"]) {
    const buff = buffs?.[kind];
    if (!buff || buff.remaining <= 0 || buff.power <= 0) continue;
    const hp = kind === "healthRegen";
    const full = buff.full ? (hp ? " §7（生命已满）" : " §7（灵力已满）") : "";
    lines.push((hp ? "§c回血" : "§b回灵") + " +" + buff.power + "/秒 §f剩余 " + buff.remaining + "秒" + full);
  }
  return lines.join("  ");
}

/** 面板模板定义 */
const PANEL_TEMPLATES = Object.freeze({
  personal: [
    "§f[ §b§l还真面板 §r§f] §8- §f{{name}}",
    "§8━━━━━━━━━━━━━━━━━━",
    "§c▪ 生命: §f{{hp}}/{{maxHealth}}   §e▪ 境界: {{realmName}}",
    "§b▪ 灵力: §f{{mana}}/{{maxMana}}   §3▪ 修为: §f{{exp}}/{{expReq}}",
    "§6▪ 攻击: §f{{attack}}   §a▪ 防御: §f{{defense}}",
    "§e▪ 暴击率: §f{{criticalChance}}%   §6▪ 暴击加成: §f{{criticalDamage}}%",
    "§a▪ 闪避率: §f{{evasion}}%   §b▪ 命中加成: §f{{accuracy}}%",
    "§7▪ 免暴率: §f{{criticalResistance}}%   §7▪ 爆伤减免: §f{{criticalDamageReduction}}%",
    "§d▪ 吸血: §f{{lifeSteal}}%   §c▪ 回血: §f{{healthRegen}}   §9▪ 回灵: §f{{manaRegen}}",
    "{{recovery}}",
  ],
  combat: [
    " §f[ §c战斗面板 §f]  §8-§f  {{name}}",
    " §f▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁",
    "§c▪ HP: §f{{hp}}/{{maxHealth}}   §3▪ MP: §f{{mana}}/{{maxMana}}   §e▪ 护盾: §f{{shield}}",
    "§6▪ 上次伤害: §f{{lastDamage}}   §4▪ 吸血恢复: §f{{lastLifeSteal}}",
    "{{recovery}}",
  ],
  status: [
    "§f[§c修仙状态§f]§8 -- §f{{name}}§7",
    "§f▁▁▁▁▁▁▁▁▁▁▁▁▁▁",
    "§0▪ §b灵石: §f{{spiritStone}}    §0▪ §e耀金: §f{{gold}}",
    "§1▪ §3修道: §f{{days}} 载    §0▪ §7瘴气进度: §f{{miasma}}/100",
    "§2▪ §d剧情: §f{{storyDone}}    §2▪ §5任务: §f{{questDone}}",
    "{{#if questLine}}{{questLine}}{{/if}}",
    "{{#if treasure}}§3▪ §a筑基奇物： §r{{treasure}}{{/if}}",
    "{{#if techniqueLine}}{{techniqueLine}}{{/if}}",
    "§f当前功法修炼人数: §e§l{{peersCount}}§r",
    "{{#if peerNames}}§3▪ §l§f修行玩家 §r{{peerNames}}{{/if}}",
  ],
  quest: [
    "§f[ §d任务进度 §f] §8- §f{{name}}",
    "§f▁▁▁▁▁▁▁▁▁▁▁▁▁▁",
    "{{questLines}}",
    "{{#if moreLine}}{{moreLine}}{{/if}}",
    "{{#if claimableLine}}{{claimableLine}}{{/if}}",
  ],
  learning: [
    "--------[领悟功法中]--------",
    "§0▪ §f时间 {{remaining}}s",
    "§3▪ §b灵力 §f{{mana}}/{{maxMana}}",
    "{{#if lowMana}}§4▪ §f当前灵力过低，无法继续领悟功法！{{/if}}",
    "{{#if techniqueLine}}{{techniqueLine}}{{/if}}",
  ],
  trial: [
    "§6§l====== [ 渡劫试炼 ] ======",
    "§e剩余雷劫: §f{{roundsLeft}} 次   §c倒计时: §f{{timerSeconds}}s   §4预计伤害: §f{{roundDamage}}",
    "{{bar}}",
    "§7手持第一格末影珍珠右键进行灵力对冲！",
  ],
});

/**
 * 渲染 51 格雷劫判定条。
 * @param {number} target
 * @param {number} cursor
 */
export function renderTrialBar(target, cursor) {
  const segs = [];
  for (let i = 0; i <= 50; i += 2) {
    const isTarget = Math.abs(i - target) <= 1;
    const isCursor = Math.abs(i - cursor) <= 1;
    if (isCursor && isTarget) segs.push("§a◆");
    else if (isCursor) segs.push("§e▲");
    else if (isTarget) segs.push("§c█");
    else segs.push("§8─");
  }
  return `§f[${segs.join("")}§f]`;
}

/** 设置短期 ActionBar 提示（高优先级） */
/** @param {string} playerId @param {string} text @param {number} [durationMs] */
export function pushTransientHint(playerId, text, durationMs = 1500) {
  transientHints.set(playerId, { text, expiresAt: Date.now() + durationMs });
}

/** 展示 USF 打怪血条 */
/** @param {import("@minecraft/server").Player} player @param {number} current @param {number} max */
export function pushHurtBar(player, current, max) {
  const style = Number(world.getDynamicProperty(HURT_STYLE_KEY) ?? 0);
  if ((style !== 1 && style !== 2) || max <= 0) return;
  const profile = getProfile(player);
  if (profile.hudMode !== "none" || profile.learningTechnique || getTrialState(player.id)) return;
  const filled = Math.min(20, Math.ceil((current / max) * 20));
  const hearts = Math.ceil(current / 2);
  const bar = style === 1
    ? `§a${"||".repeat(filled)}§f${"||".repeat(20 - filled)}`
    : current <= 20 ? "".repeat(hearts) : ` × ${hearts}`;
  pushTransientHint(player.id, `${bar}  ${current}/${max}`, 1800);
  player.onScreenDisplay.setActionBar(`${bar}  ${current}/${max}`);
}

/**
 * 为指定玩家刷新一次 HUD ActionBar。
 * @param {import("@minecraft/server").Player} player
 * @param {import("@minecraft/server").Player[]} peers
 */
export function renderPlayerHud(player, peers) {
  if (!isPlayerInitialized(player)) {
    transientHints.delete(player.id);
    player.onScreenDisplay.setActionBar("");
    return;
  }
  const hint = transientHints.get(player.id);
  if (hint) {
    if (Date.now() < hint.expiresAt) {
      player.onScreenDisplay.setActionBar(hint.text);
      return;
    }
    transientHints.delete(player.id);
  }

  const trial = getTrialState(player.id);
  if (trial) {
    const text = renderLines(PANEL_TEMPLATES.trial, {
      roundsLeft: trial.roundsLeft,
      timerSeconds: trial.timerSeconds,
      roundDamage: trial.roundDamage,
      bar: renderTrialBar(trial.targetPos, trial.cursor),
    });
    player.onScreenDisplay.setActionBar(text);
    return;
  }

  const profile = getProfile(player);
  const crafting = craftHud(player.id);
  if (crafting) {
    player.onScreenDisplay.setActionBar(crafting);
    return;
  }
  const stats = getComputedStats(player);
  if (!stats) return;

  const tech = getTechnique(profile.technique, profile.techniqueItem);
  const techLabel = formatTechniqueLabel(profile.technique);
  const techniqueLine = tech ? `§4▪ ${tech.tier}功法 §r${techLabel}` : "";

  if (profile.hudMode === "none" && profile.learningTechnique && profile.techniqueRemaining > 0) {
    const text = renderLines(PANEL_TEMPLATES.learning, {
      remaining: profile.techniqueRemaining,
      mana: profile.mana,
      maxMana: stats.final.maxMana,
      lowMana: tech !== undefined && profile.mana < tech.manaCost,
      techniqueLine,
    });
    player.onScreenDisplay.setActionBar(text);
    return;
  }

  if (profile.hudMode === "personal") {
    const realm = getRealm(profile.realm);
    const text = renderLines(PANEL_TEMPLATES.personal, {
      name: player.name,
      hp: profile.hp,
      maxHealth: fmtBonus(stats.base.maxHealth, stats.equipment.maxHealth),
      realmName: realm.name,
      mana: profile.mana,
      maxMana: fmtBonus(stats.base.maxMana, stats.equipment.maxMana),
      exp: profile.exp,
      expReq: realm.expRequired,
      attack: fmtBonus(stats.base.attack, stats.equipment.attack + stats.buffs.attack),
      defense: fmtBonus(stats.base.defense, stats.equipment.defense + stats.buffs.defense),
      criticalChance: fmtBonus(stats.base.criticalChance, stats.equipment.criticalChance),
      evasion: fmtBonus(stats.base.evasion, stats.equipment.evasion),
      criticalDamage: fmtBonus(stats.base.criticalDamage, stats.equipment.criticalDamage),
      criticalDamageReduction: fmtBonus(stats.base.criticalDamageReduction, stats.equipment.criticalDamageReduction),
      accuracy: fmtBonus(stats.base.accuracy, stats.equipment.accuracy),
      criticalResistance: fmtBonus(stats.base.criticalResistance, stats.equipment.criticalResistance),
      lifeSteal: fmtBonus(stats.base.lifeSteal, stats.equipment.lifeSteal),
      healthRegen: fmtBonus(stats.base.healthRegen, stats.equipment.healthRegen),
      manaRegen: fmtBonus(stats.base.manaRegen, stats.equipment.manaRegen),
      recovery: formatRecovery(profile.buffs),
    });
    player.onScreenDisplay.setActionBar(text);
    return;
  }

  if (profile.hudMode === "combat") {
    const text = renderLines(PANEL_TEMPLATES.combat, {
      name: player.name,
      hp: profile.hp,
      maxHealth: stats.final.maxHealth,
      mana: profile.mana,
      maxMana: stats.final.maxMana,
      shield: profile.shield,
      recovery: formatRecovery(profile.buffs),
      lastDamage: profile.lastCombat.ttl > 0 ? profile.lastCombat.damage : 0,
      lastLifeSteal: profile.lastCombat.ttl > 0 ? profile.lastCombat.lifeSteal : 0,
    });
    player.onScreenDisplay.setActionBar(text);
    return;
  }

  if (profile.hudMode === "status") {
    const peerNames = peers.filter((p) => p.id !== player.id).map((p) => p.name).join("§7, §f");
    const questOverview = getQuestOverview(player);
    const questLine = questOverview.totalCount === 0
      ? "§6▪ 任务: §7暂无任务"
      : questOverview.current
        ? `§6▪ 主线: §f${questOverview.current.name} §7(${questOverview.currentProgress}/${questOverview.current.objective.target})`
        : "§6▪ 主线: §a已全部完成";
    const text = renderLines(PANEL_TEMPLATES.status, {
      name: player.name,
      spiritStone: profile.spiritStone,
      gold: profile.gold,
      days: profile.days,
      miasma: profile.miasma,
      storyDone: profile.storyDone,
      questDone: profile.questDone,
      questLine,
      treasure: formatTreasureLabel(profile.treasure),
      techniqueLine,
      peersCount: Math.max(1, peers.length),
      peerNames,
    });
    player.onScreenDisplay.setActionBar(text);
    return;
  }

  if (profile.hudMode === "quest") {
    const accepted = getAcceptedQuests(player);
    const overview = getQuestOverview(player);
    const MAX_LINES = 4;
    const lines = accepted.slice(0, MAX_LINES).map(({ quest, progress, status }) => {
      const typeLabel = quest.type === "main" ? "§6主线" : "§b支线";
      const progressText = `${progress}/${quest.objective.target}`;
      return status === "claimable"
        ? `${typeLabel} §f${quest.name} §a✔可领取`
        : `${typeLabel} §f${quest.name} §7${progressText}`;
    });
    if (!lines.length) lines.push("§7暂无已接受任务，请在主菜单·任务系统中接受");
    const text = renderLines(PANEL_TEMPLATES.quest, {
      name: player.name,
      questLines: lines.join("\n"),
      moreLine: accepted.length > MAX_LINES ? `§7…另有 ${accepted.length - MAX_LINES} 个任务进行中` : "",
      claimableLine: overview.claimableCount > 0 ? `§a★ ${overview.claimableCount} 个任务可领取奖励` : "",
    });
    player.onScreenDisplay.setActionBar(text);
  }
}
