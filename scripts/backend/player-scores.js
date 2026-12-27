import { world } from "@minecraft/server";
import { clampInt32 } from "../core/storage.js";
import { ATTRIBUTE_SCHEMAS } from "../data/attributes.js";
import { PLAYER_SCORES } from "../data/player-scores.js";
import { getRealm } from "../data/realms.js";

/** @param {string} id */
function objective(id) {
  return world.scoreboard.getObjective(id) ?? world.scoreboard.addObjective(id, id);
}

/** 在 worldLoad 创建输入和派生计分项，不清空已有分数。 */
export function initPlayerScores() {
  for (const id of Object.values(PLAYER_SCORES)) objective(id);
  for (const id of ["jy2", "wqlx", "rw", "rwa"]) objective(id);
  for (const schema of ATTRIBUTE_SCHEMAS) {
    if (schema.mirrorBase) objective(schema.mirrorBase);
    if (schema.mirrorFinal) objective(schema.mirrorFinal);
  }
}

/**
 * 沿用旧地图的 uuid 计数器，也保留旧脚本已分配的编号范围。
 * @param {import("@minecraft/server").ScoreboardObjective} board
 * @param {number | undefined} existing
 */
function resolveUid(board, existing) {
  const counter = board.getScore("add") ?? 0;
  const last = Math.max(counter, Number(world.getDynamicProperty("gold:next_uid") ?? 0));
  const uid = existing ?? last + 1;
  const next = Math.max(last, uid);
  if (counter !== next) board.setScore("add", next);
  return uid;
}

/**
 * 仅首次迁移时采用旧档数值。此后读写直接落到计分板，避免缓存覆盖同 tick 的命令。
 * 访问器不可枚举，保存 DP 或合成进度拷贝时自动排除计分项。
 * @param {import("@minecraft/server").Player} player
 * @param {import("./player-state.js").PlayerProfile} profile
 */
export function bindPlayerScores(player, profile) {
  for (const field of /** @type {Array<keyof typeof PLAYER_SCORES>} */ (Object.keys(PLAYER_SCORES))) {
    const id = PLAYER_SCORES[field];
    let board = objective(id);
    const current = board.getScore(player);
    const legacy = field === "attackPlus" ? profile.extraStats.attack : profile[field];
    let value = Number.isFinite(legacy) ? legacy : current;
    if (field === "uid") value = resolveUid(board, value);
    if (field === "hp") {
      value ??= getRealm(profile.realm).stats.maxHealth ?? 200;
      // 只在首次读档时修复旧档遗留的非正生命。
      if (value <= 0) value = 1;
    }
    value ??= field === "spiritStone" ? 100 : 0;
    const signed = field === "hp" || field === "attackPlus";
    /** @param {number} n */
    const normalize = n => clampInt32(signed ? n : Math.max(0, n));
    const initial = normalize(value);
    if (current !== initial) board.setScore(player, initial);

    Object.defineProperty(profile, field, {
      enumerable: false,
      get() {
        if (!board.isValid) board = objective(id);
        const score = board.getScore(player);
        // 移除分数不应等同于扣血致死，显式设置为 0 才触发死亡。
        if (score === undefined) return field === "hp" ? 1 : 0;
        return signed ? score : Math.max(0, score);
      },
      set(next) {
        if (!board.isValid) board = objective(id);
        board.setScore(player, normalize(next));
      },
    });
  }
  delete profile.extraStats.attack;
}
