import { getRealm } from "../data/realms.js";
import { COUNTERS, NUMERIC_REWARDS, OBJECTIVES } from "../data/quests.js";

export function compare(value, operator, target) {
  if (!Number.isFinite(value)) return false;
  switch (operator) {
    case ">": return value > target;
    case "<": return value < target;
    case "=": return value === target;
    case "!=": return value !== target;
    case "<=": return value <= target;
    case ">=": return value >= target;
    default: return false;
  }
}

export function matchesEvent(o, event) {
  if (o.kind === "kill" && event.kind === "kill_mob") return true;
  if (o.kind !== event.kind) return false;
  switch (o.kind) {
    case "kill_mob":
    case "interact": return o.name ? o.name === event.name : o.mob === event.mob;
    case "consume":
    case "craft": return o.item === event.item;
    case "break_block":
    case "place_block": return o.block === event.block;
    case "event": return o.event === event.event;
    default: return COUNTERS.includes(o.kind);
  }
}

export function countEvent(objectives, run, event) {
  let changed = false;
  objectives.forEach((o, i) => {
    if (!matchesEvent(o, event)) return;
    const current = run.counts[i] ?? 0;
    const next = Math.min(o.target, current + (event.amount ?? 1));
    if (next > current) {
      run.counts[i] = next;
      changed = true;
    }
  });
  return changed;
}

function readValue(o, ctx, count) {
  const p = ctx.profile;
  if (COUNTERS.includes(o.kind)) return count;
  switch (o.kind) {
    case "technique": return Number(p.technique > 0 && !p.learningTechnique && !(p.techniqueRemaining > 0)
      && (!o.id || o.id === p.technique));
    case "tag": return Number(ctx.hasTag(o.tag));
    case "score": return ctx.score(o.objective);
    case "variable": return ctx.variables[o.variable] ?? 0;
    case "quest": return Number(ctx.completed.includes(o.id));
    case "item":
    case "submit_item": return ctx.inventory().get(o.item) ?? 0;
    case "equipment": return Number(ctx.equipment().has(o.item));
    case "dimension": return Number(ctx.dimension === o.dimension);
    case "location": {
      const { x, y, z } = ctx.location;
      return Number((!o.dimension || o.dimension === ctx.dimension) &&
        Math.hypot(x - o.x, y - o.y, z - o.z) <= o.radius);
    }
  }
}

export function objectiveLabel(o) {
  const detail = o.label || o.name || o.mob || o.item || o.block || o.tag || o.event || o.objective
    || o.variable || o.id || (o.kind === "location" ? [o.dimension ?? "", o.x, o.y, o.z, "半径" + o.radius].join(" ") : o.dimension);
  return OBJECTIVES[o.kind] + (detail ? " " + detail : "");
}

export function evaluate(group, ctx, counts = []) {
  const any = group.mode === "any";
  const reserved = new Map();
  const rows = group.objectives.map((o, i) => {
    let value = readValue(o, ctx, counts[i] ?? 0);
    if (!any && o.kind === "submit_item") {
      const used = reserved.get(o.item) ?? 0;
      value = Math.max(0, value - used);
      reserved.set(o.item, used + o.target);
    }
    const op = o.operator ?? ">=";
    const done = compare(value, op, o.target);
    let text = objectiveLabel(o);
    if (o.kind === "score" && o.objective === "dj" && op === ">=" && value !== undefined) text += " " + getRealm(value).name + "§r / " + getRealm(o.target).name + "§r";
    else if (o.kind === "score" || o.kind === "variable") text += " " + (value ?? "未设置") + " " + op + " " + o.target;
    else text += " " + Math.min(value, o.target) + "/" + o.target;
    return { o, value, done, text };
  });
  const done = any ? rows.some(r => r.done) : rows.every(r => r.done);
  const submit = new Map();
  if (done) {
    for (const { o } of any ? [rows.find(r => r.done)] : rows) {
      if (o.kind === "submit_item") submit.set(o.item, (submit.get(o.item) ?? 0) + o.target);
    }
  }
  return { rows, done, submit, summary: rows.length === 1 ? rows[0].text :
    (any ? "任一" : "全部") + " " + rows.filter(r => r.done).length + "/" + rows.length };
}

export function formatQuestType(q) {
  return q.type === "main" ? "主线" : "支线";
}

export function formatQuestRewards(rewards = {}) {
  const parts = [];
  for (const [key, label] of Object.entries(NUMERIC_REWARDS)) {
    if (rewards[key]) parts.push(label + "+" + rewards[key]);
  }
  for (const i of rewards.items ?? []) parts.push((i.label || i.item) + "×" + i.amount);
  for (const s of rewards.scores ?? []) parts.push(s.objective + (s.amount > 0 ? "+" : "") + s.amount);
  for (const t of rewards.tags ?? []) parts.push((t.remove ? "移除" : "添加") + "标签 " + t.tag);
  if (rewards.commands?.length) parts.push("特殊奖励");
  return parts.join("  ") || "无";
}
