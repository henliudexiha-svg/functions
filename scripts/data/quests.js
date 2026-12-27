/**
 * 任务系统数据表（单一数据源）。
 * 主线任务按数组顺序依次解锁（前一个领取奖励后解锁下一个）；支线任务独立开放。
 * 当前任务表为空，待添加任务后任务系统才会展示内容。
 *
 * objective.kind 说明：
 * - realm: 境界等级达到 target
 * - technique: 已彻底领悟任意功法（target 固定为 1）
 * - treasure: 已拥有筑基奇物（target 固定为 1）
 * - kill: 累计击杀怪物数量达到 target
 * - kill_mob: 累计击杀指定怪物数量达到 target（mob 为实体 id；name 为命名牌名，设置后按命名牌匹配）
 * - exp: 持有修为达到 target
 * - days: 修道天数达到 target
 * - stone: 持有灵石数量达到 target
 *
 * repeatable: true 的任务领取奖励后清空自身进度计数，可再次接受（可重复任务）。
 *
 * 条目示例（添加时参照此结构）：
 * {
 *   id: 1, type: "main", name: "任务名",
 *   description: "任务描述。",
 *   objective: { kind: "realm", target: 1 },
 *   rewards: { exp: 50, spiritStone: 50 },
 * }
 *
 * @typedef {"main" | "side"} QuestType
 * @typedef {"realm" | "technique" | "treasure" | "kill" | "kill_mob" | "exp" | "days" | "stone"} QuestObjectiveKind
 * @typedef {{
 *   id: number,
 *   type: QuestType,
 *   name: string,
 *   description: string,
 *   repeatable?: boolean,
 *   objective: { kind: QuestObjectiveKind, target: number, mob?: string, name?: string, label?: string },
 *   rewards: { exp?: number, spiritStone?: number, gold?: number, items?: ReadonlyArray<{ item: string, amount: number, label?: string }> },
 * }} QuestDefinition
 */

/** @type {readonly QuestDefinition[]} */
export const QUESTS = Object.freeze([
  // 在此添加主线任务（type: "main"，按数组顺序依次解锁）
  {
    id: 1, type: "main", name: "初聚灵力",
    description: "踏上修行之路，积攒十点修为。",
    objective: { kind: "exp", target: 10 },
    rewards: {},
  },
  // 在此添加支线任务（type: "side"，独立开放）
  {
    id: 101, type: "side", name: "清剿僵尸",
    description: "击杀十只僵尸，还一方安宁。",
    objective: { kind: "kill_mob", mob: "minecraft:zombie", label: "僵尸", target: 10 },
    rewards: { exp: 1, spiritStone: 1, items: [{ item: "minecraft:diamond", amount: 10, label: "钻石" }] },
  },
  {
    id: 102, type: "side", name: "讨伐千年僵尸",
    description: "击杀一只千年僵尸。可重复接取。",
    repeatable: true,
    objective: { kind: "kill_mob", name: "千年僵尸", label: "千年僵尸", target: 1 },
    rewards: {},
  },
]);

/** @param {number} id */
export function getQuest(id) {
  return QUESTS.find((q) => q.id === id);
}
