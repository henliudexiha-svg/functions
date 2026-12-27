import { world } from "@minecraft/server";
import { eventBus } from "../core/event-bus.js";
import { clampInt32, readJsonProperty, readMirrorScore, writeJsonProperty, writeMirrorScore } from "../core/storage.js";
import { ATTRIBUTE_SCHEMAS } from "../data/attributes.js";
import { getRealm } from "../data/realms.js";

/**
 * 玩家档案管理（唯一真值存储在 Player DynamicProperty 中）。
 * 首次加载时可从旧计分板迁移历史进度；运行时仅向已有计分板单向镜像，供外部剧情只读。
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
 *   extraStats: Record<string, number>,
 *   lastCombat: { damage: number, lifeSteal: number, ttl: number },
 * }} PlayerProfile
 */

const PROFILE_KEY = "gold:profile_v2";
const SNAPSHOT_KEY = "gold:snapshot_v2";
const WORLD_UID_KEY = "gold:next_uid";
const PROFILE_VERSION = 2;

/** @type {Map<string, PlayerProfile>} */
const cache = new Map();
/** @type {Map<string, import("./stat-pipeline.js").ComputedStats>} */
const computedCache = new Map();
/** @type {Map<string, Record<string, number>>} */
const lastNotifiedStats = new Map();

/** 分配递增唯一玩家编号 */
function allocateUid() {
  const current = Number(world.getDynamicProperty(WORLD_UID_KEY) ?? 0) + 1;
  world.setDynamicProperty(WORLD_UID_KEY, current);
  return current;
}

/**
 * 创建新玩家默认档案（若旧计分板已有数据则平滑迁移一次）。
 * @param {import("@minecraft/server").Player} player
 * @returns {PlayerProfile}
 */
function createInitialProfile(player) {
  const legacyRealm = readMirrorScore(player, "dj");
  const hasLegacy = legacyRealm !== undefined;
  const realm = hasLegacy ? Math.max(0, legacyRealm) : 0;
  const realmDef = getRealm(realm);
  const uid = readMirrorScore(player, "uuid") ?? allocateUid();

  return {
    version: PROFILE_VERSION,
    uid,
    realm,
    exp: readMirrorScore(player, "jy") ?? 0,
    miasma: readMirrorScore(player, "zq") ?? 0,
    hp: readMirrorScore(player, "hp") ?? realmDef.stats.maxHealth ?? 200,
    mana: readMirrorScore(player, "ll") ?? 0,
    shield: readMirrorScore(player, "shxs") ?? 0,
    spiritStone: readMirrorScore(player, "ls") ?? 100,
    gold: readMirrorScore(player, "yj") ?? 0,
    days: readMirrorScore(player, "day") ?? 0,
    treasure: readMirrorScore(player, "tdqw") ?? 0,
    technique: readMirrorScore(player, "gf") ?? 0,
    techniqueRemaining: readMirrorScore(player, "gftime") ?? 0,
    learningTechnique: player.hasTag("gf"),
    disarmTicks: readMirrorScore(player, "wqjx") ?? 0,
    questDone: readMirrorScore(player, "rw") ?? 0,
    questCurrent: readMirrorScore(player, "rwa") ?? 0,
    storyDone: readMirrorScore(player, "jq") ?? 0,
    storyTarget: readMirrorScore(player, "jqa") ?? 0,
    hudMode: "personal",
    buffs: {},
    extraStats: {},
    lastCombat: { damage: 0, lifeSteal: 0, ttl: 0 },
  };
}

/**
 * 读取或初始化玩家档案。
 * @param {import("@minecraft/server").Player} player
 * @returns {PlayerProfile}
 */
export function getProfile(player) {
  let profile = cache.get(player.id);
  if (profile) return profile;

  const saved = readJsonProperty(player, PROFILE_KEY, null);
  const hasProfile = saved && typeof saved === "object" && saved.version === PROFILE_VERSION;
  if (hasProfile) {
    profile = {
      ...createInitialProfile(player),
      ...saved,
      buffs: saved.buffs && typeof saved.buffs === "object" ? saved.buffs : {},
      extraStats: saved.extraStats && typeof saved.extraStats === "object" ? saved.extraStats : {},
      lastCombat: saved.lastCombat && typeof saved.lastCombat === "object"
        ? saved.lastCombat
        : { damage: 0, lifeSteal: 0, ttl: 0 },
    };
  } else {
    profile = createInitialProfile(player);
  }
  // 正常死亡在复活前就已写回正数生命。只修复首次读档时遗留的异常值，
  // 避免对旧存档追加死亡惩罚，也不干扰运行中的扣血与保命判定。
  const stuck = !Number.isFinite(profile.hp) || profile.hp <= 0;
  if (stuck) profile.hp = 1;
  if (!hasProfile || stuck) writeJsonProperty(player, PROFILE_KEY, profile);
  cache.set(player.id, profile);
  return profile;
}

/**
 * 持久化玩家档案到 DynamicProperty。
 * @param {import("@minecraft/server").Player} player
 * @param {PlayerProfile} [profile]
 */
export function saveProfile(player, profile = getProfile(player)) {
  profile.hp = clampInt32(profile.hp);
  profile.mana = clampInt32(Math.max(0, profile.mana));
  profile.shield = clampInt32(Math.max(0, profile.shield));
  profile.exp = clampInt32(Math.max(0, profile.exp));
  profile.spiritStone = clampInt32(Math.max(0, profile.spiritStone));
  profile.gold = clampInt32(Math.max(0, profile.gold));
  writeJsonProperty(player, PROFILE_KEY, profile);
}

/**
 * 重置玩家档案到初始凡人状态（保留 uid）。
 * @param {import("@minecraft/server").Player} player
 */
export function resetProfile(player) {
  const prev = getProfile(player);
  const fresh = createInitialProfile(player);
  fresh.uid = prev.uid;
  fresh.realm = 0;
  fresh.exp = 0;
  fresh.miasma = 0;
  fresh.hp = 200;
  fresh.mana = 0;
  fresh.shield = 0;
  fresh.treasure = 0;
  fresh.technique = 0;
  fresh.techniqueRemaining = 0;
  fresh.learningTechnique = false;
  fresh.buffs = {};
  cache.set(player.id, fresh);
  saveProfile(player, fresh);
  return fresh;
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

  // 单向只读镜像到计分板（仅对外部剧情/地图兼容）
  const realmDef = getRealm(profile.realm);
  writeMirrorScore(player, "hp", profile.hp);
  writeMirrorScore(player, "ll", profile.mana);
  writeMirrorScore(player, "shxs", profile.shield);
  writeMirrorScore(player, "dj", profile.realm);
  writeMirrorScore(player, "jy", profile.exp);
  writeMirrorScore(player, "jy2", realmDef.expRequired);
  writeMirrorScore(player, "ls", profile.spiritStone);
  writeMirrorScore(player, "yj", profile.gold);
  writeMirrorScore(player, "tdqw", profile.treasure);
  writeMirrorScore(player, "gf", profile.technique);
  writeMirrorScore(player, "gftime", profile.techniqueRemaining);
  writeMirrorScore(player, "day", profile.days);
  writeMirrorScore(player, "zq", profile.miasma);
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
