import { world } from "@minecraft/server";

const MIN_SCORE = -2147483648;
const MAX_SCORE = 2147483647;

/**
 * 限制为 32 位有符号整数。
 * @param {number} value
 */
export function clampInt32(value) {
  return Math.max(MIN_SCORE, Math.min(MAX_SCORE, Math.trunc(value)));
}

/**
 * 从世界或实体读取 JSON DynamicProperty。
 * @template T
 * @param {import("@minecraft/server").World | import("@minecraft/server").Entity} target
 * @param {string} key
 * @param {T} fallback
 * @returns {T}
 */
export function readJsonProperty(target, key, fallback) {
  const raw = target.getDynamicProperty(key);
  if (typeof raw !== "string") return fallback;
  try {
    return JSON.parse(raw);
  } catch (error) {
    console.warn(`[Gold Storage] 解析属性 ${key} 失败: ${error}`);
    return fallback;
  }
}

/**
 * 向世界或实体写入 JSON DynamicProperty。
 * @param {import("@minecraft/server").World | import("@minecraft/server").Entity} target
 * @param {string} key
 * @param {unknown} value
 */
export function writeJsonProperty(target, key, value) {
  target.setDynamicProperty(key, value === undefined ? undefined : JSON.stringify(value));
}

/**
 * 只读/兼容层：读取计分板分数（用于兼容外部剧情/地图命令或旧存档迁移）。
 * @param {import("@minecraft/server").Entity | string} participant
 * @param {string} objective
 * @returns {number | undefined}
 */
export function readMirrorScore(participant, objective) {
  try {
    return world.scoreboard.getObjective(objective)?.getScore(participant);
  } catch {
    return undefined;
  }
}

/**
 * 兼容镜像层：仅在目标计分板已存在时同步镜像值，供外部 MCFunction / 剧情只读消费。
 * 不作为内部真值来源。
 * @param {import("@minecraft/server").Entity | string} participant
 * @param {string} objective
 * @param {number} value
 */
export function writeMirrorScore(participant, objective, value) {
  const obj = world.scoreboard.getObjective(objective);
  if (!obj) return;
  const clamped = clampInt32(value);
  try {
    if (obj.getScore(participant) !== clamped) obj.setScore(participant, clamped);
  } catch {
    obj.setScore(participant, clamped);
  }
}
