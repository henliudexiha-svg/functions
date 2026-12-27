import { bindPlayerScores } from "./player-scores.js";
import { eventBus } from "../core/event-bus.js";
import { readJsonProperty, readMirrorScore, writeJsonProperty, writeMirrorScore } from "../core/storage.js";
import { ATTRIBUTE_SCHEMAS } from "../data/attributes.js";
import { getRealm } from "../data/realms.js";

/**
 * 玩家数值读写计分板，复杂数据保存在玩家动态属性中。
 * 旧档数值在首次加载时迁移。基础、最终属性及任务摘要为脚本输出。
 *
 * @typedef {"healthRegen" | "manaRegen" | "attack" | "defense"} BuffKind
 * @typedef {{ power: number, remaining: number }} TimedBuff
 * @typedef {"none" | "personal" | "combat" | "trial" | "status" | "quest"} HudMode
 *
 * @typedef {{
 *   version: number,
 *   uid: number,
 *   realm: number,
 *   exp: number,
 *   miasma: number,
 *   hp: number,
 *   mana: number,
 *   shield: number,
 *   spiritStone: number,
 *   gold: number,
 *   days: number,
 *   treasure: number,
 *   treasureItem?: Pick<import("../data/treasures.js").TreasureDefinition, "id" | "stats" | "effects">,
 *   technique: number,
 *   techniqueItem?: Pick<import("./technique-service.js").TechniqueSpec, "type" | "duration" | "manaCost" | "attributes" | "baseDivisors">,
 *   techniqueRemaining: number,
 *   learningTechnique: boolean,
 *   disarmTicks: number,
 *   questDone: number,
 *   questCurrent: number,
 *   storyDone: number,
 *   storyTarget: number,
 *   crafts?: Record<string, { level: number, exp: number, batchId: number }>,
 *   hudMode: HudMode,
 *   buffs: Partial<Record<BuffKind, TimedBuff>>,
 *   attackPlus: number,
 *   extraStats: Record<string, number>,
 *   lastCombat: { damage: number, lifeSteal: number, ttl: number },
 * }} PlayerProfile
 */

const PROFILE_KEY = "gold:profile_v2";
const SNAPSHOT_KEY = "gold:snapshot_v2";
const PROFILE_VERSION = 2;

/** @type {Map<string, PlayerProfile>} */
const cache = new Map();
/** @type {Map<string, import("./stat-pipeline.js").ComputedStats>} */
const computedCache = new Map();
/** @type {Map<string, Record<string, number>>} */
const lastNotifiedStats = new Map();

/**
 * 旧版 DP 中的数值字段只迁移一次。迁移完成后保存的档案不再含这些字段。
 * @param {import("@minecraft/server").Player} player
 * @returns {PlayerProfile}
 */
export function getProfile(player) {
  const cached = cache.get(player.id);
  if (cached) return cached;

  const saved = readJsonProperty(player, PROFILE_KEY, null);
  const data = saved?.version === PROFILE_VERSION ? saved : {};
  const profile = /** @type {PlayerProfile} */ ({
    version: PROFILE_VERSION,
    hudMode: "personal",
    questDone: readMirrorScore(player, "rw") ?? 0,
    questCurrent: readMirrorScore(player, "rwa") ?? 0,
    learningTechnique: player.hasTag("gf"),
    ...data,
    buffs: data.buffs && typeof data.buffs === "object" ? data.buffs : {},
    extraStats: data.extraStats && typeof data.extraStats === "object" ? data.extraStats : {},
    lastCombat: data.lastCombat && typeof data.lastCombat === "object"
      ? data.lastCombat : { damage: 0, lifeSteal: 0, ttl: 0 },
  });
  bindPlayerScores(player, profile);
  saveProfile(player, profile);
  cache.set(player.id, profile);
  return profile;
}

/**
 * 只持久化复杂数据。数值字段由 bindPlayerScores 的访问器实时读写。
 * @param {import("@minecraft/server").Player} player
 * @param {PlayerProfile} [profile]
 */
export function saveProfile(player, profile = getProfile(player)) {
  writeJsonProperty(player, PROFILE_KEY, profile);
}

/**
 * 重置修行与永久加成，保留编号、货币、天数与剧情进度。
 * @param {import("@minecraft/server").Player} player
 */
export function resetProfile(player) {
  const profile = getProfile(player);
  Object.assign(profile, {
    realm: 0, exp: 0, miasma: 0, hp: getRealm(0).stats.maxHealth, mana: 0, shield: 0,
    treasure: 0, treasureItem: undefined, technique: 0, techniqueItem: undefined,
    techniqueRemaining: 0, learningTechnique: false, disarmTicks: 0,
    hudMode: "personal", buffs: {}, extraStats: {}, attackPlus: 0,
    lastCombat: { damage: 0, lifeSteal: 0, ttl: 0 },
  });
  saveProfile(player, profile);
  return profile;
}

/** @param {string} playerId */
export function unloadProfile(playerId) {
  cache.delete(playerId);
  computedCache.delete(playerId);
  lastNotifiedStats.delete(playerId);
}

/**
 * 保存计算后的属性快照，触发属性变化事件，并单向镜像到已有计分板。
 * @param {import("@minecraft/server").Player} player
 * @param {import("./stat-pipeline.js").ComputedStats} stats
 * @param {number} weaponType
 */
export function applyComputedStats(player, stats, weaponType) {
  const profile = getProfile(player);
  computedCache.set(player.id, stats);

  // 限制当前血蓝不超过最终上限
  if (profile.hp > stats.final.maxHealth) profile.hp = stats.final.maxHealth;
  if (profile.mana > stats.final.maxMana) profile.mana = stats.final.maxMana;

  // 属性变化通知（对比基础属性）
  const prev = lastNotifiedStats.get(player.id);
  /** @type {Record<string, number>} */
  const current = {};
  /** @type {Array<{ id: string, label: string, color: string, value: number }>} */
  const changes = [];
  for (const schema of ATTRIBUTE_SCHEMAS) {
    if (!schema.notifyChange) continue;
    const val = stats.base[schema.id];
    current[schema.id] = val;
    if (prev && prev[schema.id] !== undefined && prev[schema.id] !== val) {
      changes.push({ id: schema.id, label: schema.label, color: schema.color, value: val });
    }
  }
  lastNotifiedStats.set(player.id, current);
  if (changes.length) {
    eventBus.emit("player:attributesChanged", { player, changes });
  }

  // 仅输出派生值，永远不回写命令方块可修改的计分项。
  writeMirrorScore(player, "jy2", getRealm(profile.realm).expRequired);
  writeMirrorScore(player, "wqlx", weaponType);
  for (const schema of ATTRIBUTE_SCHEMAS) {
    if (schema.mirrorBase) writeMirrorScore(player, schema.mirrorBase, stats.base[schema.id]);
    if (schema.mirrorFinal) writeMirrorScore(player, schema.mirrorFinal, stats.final[schema.id]);
  }
}

/** @param {import("@minecraft/server").Player} player */
export function getComputedStats(player) {
  return computedCache.get(player.id);
}

/** 进度快照字段元数据（供 /gold:bugshuju 与 /gold:bugsee 模板化展示） */
export const SNAPSHOT_FIELDS = Object.freeze([
  ["realm", "境界"],
  ["exp", "修为"],
  ["miasma", "瘴气"],
  ["spiritStone", "灵石"],
  ["gold", "耀金"],
  ["attackPlus", "永久攻击加成"],
  ["treasure", "筑基奇物"],
  ["technique", "功法"],
  ["days", "修道天数"],
  ["questDone", "已完成任务"],
  ["questCurrent", "当前任务"],
  ["storyDone", "已完成剧情"],
  ["storyTarget", "剧情目标"],
  ["uid", "玩家编号"],
]);

/** @param {import("@minecraft/server").Player} player */
export function saveProgressSnapshot(player) {
  const profile = getProfile(player);
  /** @type {Record<string, number>} */
  const data = {};
  for (const [field] of SNAPSHOT_FIELDS) data[field] = Number(profile[field] ?? 0);
  writeJsonProperty(player, SNAPSHOT_KEY, { version: PROFILE_VERSION, data: {
    ...data, techniqueItem: profile.techniqueItem, treasureItem: profile.treasureItem,
  } });
  return `已保存 ${player.name} 的玩家进度快照。`;
}

/** @param {import("@minecraft/server").Player} player */
export function readProgressSnapshot(player) {
  const snap = readJsonProperty(player, SNAPSHOT_KEY, null);
  if (!snap || snap.version !== PROFILE_VERSION || !snap.data) {
    throw new Error("该玩家没有已保存的快照。");
  }
  return /** @type {Partial<PlayerProfile>} */ (snap.data);
}

/** @param {import("@minecraft/server").Player} player */
export function restoreProgressSnapshot(player) {
  const data = readProgressSnapshot(player);
  const profile = getProfile(player);
  for (const [field] of SNAPSHOT_FIELDS) {
    if (typeof data[field] === "number" && Number.isInteger(data[field])) {
      profile[field] = data[field];
    }
  }
  profile.techniqueItem = data.techniqueItem;
  profile.treasureItem = data.treasureItem;
  profile.learningTechnique = false;
  profile.techniqueRemaining = 0;
  saveProfile(player, profile);
  eventBus.emit("player:profileRestored", { player });
  return `已恢复 ${player.name} 的玩家进度快照。`;
}

/** @param {import("@minecraft/server").Player} player @param {"cur" | "hold"} mode */
export function formatProgressView(player, mode) {
  const profile = getProfile(player);
  const source = mode === "hold" ? readProgressSnapshot(player) : profile;
  const title = mode === "hold" ? "已保存的快照（hold）" : "当前档案（cur）";
  const lines = SNAPSHOT_FIELDS.map(([key, label]) => `§7${label} (${key}) §f${source[key] ?? "未记录"}`);
  return [`§a[Gold] §f${player.name} 的${title}`, ...lines].join("\n");
}
