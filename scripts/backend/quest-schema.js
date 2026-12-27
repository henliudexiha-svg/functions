import { OBJECTIVES, OPERATORS, SCORE_PRESETS, NUMERIC_REWARDS, COUNTERS } from "../data/quests.js";

function check(ok, reason) {
  if (!ok) throw new Error(reason);
}
const str = (s, key) => check(typeof s === "string" && s.trim(), "请填写 " + key);
const int = (n, key, min = 1, max = 2147483647) =>
  check(Number.isInteger(n) && n >= min && n <= max, key + " 应为 " + min + " 到 " + max + " 的整数");
const list = (a, key) => {
  check(a === undefined || Array.isArray(a), key + " 应为数组");
  return a ?? [];
};
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
function variable(key) {
  str(key, "变量名");
  check(/^[a-zA-Z][a-zA-Z0-9_]*$/.test(key) && !(key in {}), "无效变量 " + key);
}

export function normalizeObjective(input, condition = false) {
  let o = { ...input };
  if (has(SCORE_PRESETS, o.kind)) {
    const [label, objective] = SCORE_PRESETS[o.kind];
    o = { kind: "score", objective, label: o.label || label,
      operator: o.id ? "=" : o.operator ?? ">=", target: o.id ?? o.target ?? 1 };
  }
  check(has(OBJECTIVES, o.kind), "未知目标 " + o.kind);
  if (condition) check(!COUNTERS.includes(o.kind) && o.kind !== "submit_item", "条件只能使用即时检测");
  if (["technique", "tag", "quest", "equipment", "location", "dimension"].includes(o.kind)) {
    o.target ??= 1;
    check(o.target === 1, o.kind + " 的目标值固定为 1");
  }
  if (o.kind === "score" || o.kind === "variable") {
    o.operator ??= ">=";
    check(OPERATORS.includes(o.operator), "比较符无效");
    int(o.target, "目标值", -2147483648);
    if (o.kind === "score") str(o.objective, "记分板");
    else variable(o.variable);
  } else {
    check(!o.operator || o.operator === ">=", "只有分数和变量可指定比较符");
    int(o.target, "目标数量");
  }
  if (o.kind === "quest" || (o.kind === "technique" && o.id !== undefined)) int(o.id, "编号");
  if (["kill_mob", "interact"].includes(o.kind)) str(o.name || o.mob, "实体名称或 ID");
  if (["item", "submit_item", "equipment", "craft", "consume"].includes(o.kind)) str(o.item, "物品 ID");
  if (["break_block", "place_block"].includes(o.kind)) str(o.block, "方块 ID");
  if (["dimension", "tag", "event"].includes(o.kind)) str(o[o.kind], o.kind);
  if (o.kind === "location") {
    o.radius ??= 3;
    check([o.x, o.y, o.z, o.radius].every(Number.isFinite) && o.radius > 0, "坐标或半径无效");
  }
  return o;
}

function group(src) {
  const objectives = list(src.objectives ?? (src.objective ? [src.objective] : undefined), "目标");
  check(objectives.length, "至少添加一个目标");
  const mode = src.mode ?? "all";
  check(["all", "any"].includes(mode), "目标模式无效");
  return { objectives: objectives.map(o => normalizeObjective(o)), mode };
}

function commands(entries) {
  for (const c of list(entries, "命令")) str(c, "命令");
}
function rewards(r = {}) {
  check(r && typeof r === "object" && !Array.isArray(r), "奖励格式错误");
  for (const key of Object.keys(NUMERIC_REWARDS)) if (r[key] !== undefined) int(r[key], key, 0);
  for (const i of list(r.items, "物品")) {
    str(i.item, "物品 ID");
    int(i.amount, "数量", 1, 255);
  }
  for (const s of list(r.scores, "分数")) {
    str(s.objective, "记分板");
    int(s.amount, "分数", -2147483648);
  }
  for (const t of list(r.tags, "标签")) str(t.tag, "标签");
  commands(r.commands);
  return r;
}

function base(q) {
  int(q.id, "任务编号");
  str(q.name, "任务名称");
  for (const k of ["onAccept", "onComplete", "onClaim"]) commands(q[k]);
  return { ...q, description: q.description ?? "", rewards: rewards(q.rewards) };
}

export function sideDefinition(input) {
  const q = base(input);
  int(q.id, "支线编号", 101, 999999);
  int(q.cooldown ?? 0, "冷却秒数", 0);
  for (const k of ["auto", "published", "repeatable"]) {
    check(q[k] === undefined || typeof q[k] === "boolean", k + " 应为布尔值");
  }
  const conditions = list(q.conditions, "接取条件").map(o => normalizeObjective(o, true));
  const { objectives, mode } = group(q);
  check(![...conditions, ...objectives].some(o => o.kind === "quest" && o.id === q.id), "不能要求完成自身");
  return { ...q, type: "side", category: q.category || "其他", published: q.published ?? true,
    conditions, objectives, mode };
}

function stageDefinition(s) {
  str(s.id, "阶段编号");
  check(s.id !== "end", "end 为保留编号");
  commands(s.onEnter);
  commands(s.onExit);
  for (const [k, v] of Object.entries(s.set ?? {})) {
    variable(k);
    int(v, "变量值", -2147483648);
  }
  switch (s.type) {
    case "dialogue":
      check(list(s.text, "对白").length, "缺少对白");
      for (const t of s.text) str(t, "对白");
      break;
    case "choice":
      check(list(s.options, "选项").length, "缺少选项");
      for (const opt of s.options) {
        str(opt.text, "选项文字");
        str(opt.next, "跳转目标");
      }
      break;
    case "condition": return { ...s, condition: normalizeObjective(s.condition, true) };
    case "command": commands(s.commands); break;
    case "reward": rewards(s.rewards); break;
    case "delay": int(s.seconds, "等待秒数"); break;
    case "objective": return { ...s, ...group(s) };
    case "battle":
      commands(s.commands);
      return { ...s, ...group(s.objectives || s.objective ? s :
        { objective: { kind: s.mob || s.name ? "kill_mob" : "kill", name: s.name, mob: s.mob, target: s.target } }) };
    case "location":
    case "interact":
    case "event": return { ...s, ...group({ objective: { ...s, kind: s.type, target: s.target ?? 1 } }) };
    default: throw new Error("未知阶段 " + s.type);
  }
  return s;
}

export function mainDefinitions(chapters) {
  const ids = new Set(), numbers = new Set(), out = [];
  for (const c of [...chapters].sort((a, b) => a.chapter - b.chapter)) {
    int(c.chapter, "章节");
    str(c.name, "章节名");
    check(!numbers.has(c.chapter), "重复章节 " + c.chapter);
    numbers.add(c.chapter);
    for (const src of list(c.quests, "章节任务")) {
      const q = base(src);
      check((q.id <= 100 || q.id >= 1000000) && !ids.has(q.id), "重复或占用支线编号 " + q.id);
      ids.add(q.id);
      const stages = (q.stages ?? [{ id: "goal", type: "objective", ...group(q) }]).map(stageDefinition);
      check(stages.length && new Set(stages.map(s => s.id)).size === stages.length, "阶段为空或编号重复");
      for (const s of stages) {
        const links = [s.next, s.else, ...(s.options ?? []).map(o => o.next)];
        for (const link of links) {
          check(link === undefined || link === "end" || stages.some(t => t.id === link), "未知阶段 " + link);
        }
      }
      out.push({ ...q, type: "main", chapter: c.chapter, chapterName: c.name, repeatable: false, stages });
    }
  }
  return out;
}
