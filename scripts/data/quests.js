export const MAIN_COMPONENT = "gold:main_quests";
export const OPERATORS = [">=", ">", "=", "<=", "<", "!="];
export const CATEGORIES = ["悬赏", "宗门委托", "日常任务", "限时活动", "其他"];
// 中文预设只负责录入与旧格式转换，运行时统一用 score。
export const SCORE_PRESETS = {
  realm: ["境界", "dj"], exp: ["修为", "jy"], stone: ["灵石", "ls"],
  gold: ["耀金", "yj"], days: ["修道天数", "day"], treasure: ["筑基奇物", "tdqw"],
};
export const OBJECTIVES = Object.freeze({
  technique: "领悟功法", score: "记分板", tag: "标签",
  item: "持有物品", submit_item: "上交物品", equipment: "装备", location: "到达坐标",
  dimension: "进入维度", quest: "完成任务", kill: "击杀", kill_mob: "指定击杀",
  interact: "交互", craft: "合成", consume: "完成使用", break_block: "挖掘",
  place_block: "放置", damage: "造成伤害", online_time: "在线秒数", event: "剧情事件",
  variable: "剧情变量",
});
export const COUNTERS = ["kill", "kill_mob", "interact", "craft", "consume", "break_block",
  "place_block", "damage", "online_time", "event"];
export const NUMERIC_REWARDS = { exp: "修为", spiritStone: "灵石", gold: "耀金", attackPlus: "永久攻击" };

// 仅在世界第一次初始化时导入。删除后不再回填。
export const DEFAULT_SIDES = [
  {
    id: 101, name: "清剿僵尸", category: "悬赏", description: "击杀十只僵尸，还一方安宁。",
    objectives: [{ kind: "kill_mob", mob: "minecraft:zombie", label: "僵尸", target: 10 }],
    rewards: { exp: 1, spiritStone: 1, items: [{ item: "minecraft:diamond", amount: 10, label: "钻石" }] },
  },
  {
    id: 102, name: "讨伐千年僵尸", category: "悬赏", description: "击杀一只千年僵尸。可重复接取。",
    repeatable: true, objectives: [{ kind: "kill_mob", name: "千年僵尸", target: 1 }], rewards: {},
  },
];
