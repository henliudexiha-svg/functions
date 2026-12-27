import { eventBus } from "../core/event-bus.js";
import { CATEGORIES, COUNTERS, OBJECTIVES, OPERATORS, NUMERIC_REWARDS, SCORE_PRESETS } from "../data/quests.js";
import { formatQuestRewards, objectiveLabel } from "../backend/quest-rules.js";
import { normalizeObjective } from "../backend/quest-schema.js";
import { menu, text, int, toggle, pick, confirm } from "./form-controls.js";
import { showSchemaModal } from "./form-engine.js";

const optional = (...args) => ({ ...text(...args), required: false });
const signed = (k, label, value) => int(k, label, value, -2147483648);
const held = p => p.getComponent("minecraft:inventory")?.container?.getItem(p.selectedSlotIndex)?.typeId;
const goalLabel = o => objectiveLabel(o) + " " + (o.operator || "×") + " " + o.target;
const copy = q => JSON.parse(JSON.stringify(q));

function request(player, action, data) {
  let response;
  eventBus.emit("quest:admin", { player, action, data, respond: value => { response = value; } });
  if (!response || response.error) throw response?.error ?? new Error("任务服务暂不可用");
  return response.result;
}

// 编辑的是独立草稿，只有最后保存才会发布到世界。
async function editList(p, title, list, label, edit) {
  while (p.isValid) {
    const i = await menu(p, title, "选择条目可修改或删除。", [...list.map(label), "＋ 添加"]);
    if (i === undefined) return;
    if (i < list.length) {
      const action = await menu(p, title, label(list[i]), ["修改", "删除"]);
      if (action === undefined) continue;
      if (action === 1) { list.splice(i, 1); continue; }
    }
    const entry = await edit(list[i]);
    if (entry !== undefined) list[i] = entry;
  }
}

async function objective(p, condition, old) {
  let kind = old?.kind;
  let o = old ?? {};
  if (!kind) {
    const keys = Object.keys(OBJECTIVES).filter(k => !condition || (!COUNTERS.includes(k) && k !== "submit_item"));
    const index = await menu(p, "检测方式", "境界、奇物、修为等常用数值在记分板预设里。", keys.map(k => OBJECTIVES[k]));
    if (index === undefined) return;
    kind = keys[index];
    if (kind === "score") {
      const presets = Object.values(SCORE_PRESETS);
      const i = await menu(p, "记分板预设", "可修改预设中的任意字段。", ["自定义", ...presets.map(([name, id]) => name + " · " + id)]);
      if (i === undefined) return;
      if (i) o = { label: presets[i - 1][0], objective: presets[i - 1][1] };
    }
  }
  const fields = [];
  if (kind === "score" || kind === "variable") {
    const key = kind === "score" ? "objective" : "variable";
    fields.push(text(key, "名称", o[key]), pick("op", "比较方式", OPERATORS, OPERATORS.indexOf(o.operator ?? ">=")),
      signed("target", "目标值", o.target ?? 1));
  } else if (COUNTERS.includes(kind) || ["item", "submit_item"].includes(kind)) {
    fields.push(int("target", kind === "online_time" ? "在线秒数" : "目标数量", o.target ?? 1, 1));
  }
  if (kind === "quest") fields.push(int("id", "前置任务编号", o.id, 1));
  if (kind === "technique") fields.push({ ...int("id", "功法编号（留空任意）", o.id, 1), required: false });
  if (["item", "submit_item", "equipment", "consume", "craft"].includes(kind)) {
    fields.push(text("item", "物品 ID（默认手持）", o.item ?? held(p)));
  }
  if (["kill_mob", "interact"].includes(kind)) {
    const target = p.getEntitiesFromViewDirection({ maxDistance: 12 }).find(hit =>
      hit.entity.isValid && hit.entity.typeId !== "minecraft:player")?.entity;
    fields.push(optional("name", "名称（优先匹配，默认准星目标）", old ? o.name : target?.nameTag),
      optional("mob", "实体 ID（留空名称时使用）", old ? o.mob : target?.typeId));
  }
  if (["break_block", "place_block"].includes(kind)) fields.push(text("block", "方块 ID", o.block));
  if (["dimension", "location"].includes(kind)) fields.push(text("dimension", "维度 ID", o.dimension ?? p.dimension.id));
  if (kind === "location") {
    for (const k of ["x", "y", "z"]) fields.push(signed(k, k, o[k] ?? Math.floor(p.location[k])));
    fields.push(int("radius", "半径", o.radius ?? 3, 1));
  }
  if (kind === "event" || kind === "tag") fields.push(text(kind, OBJECTIVES[kind], o[kind]));
  fields.push(optional("label", "显示名称（选填）", o.label));
  const data = await showSchemaModal(p, OBJECTIVES[kind], fields, "确定");
  if (!data) return;
  const { op, ...result } = data;
  return normalizeObjective({ ...result, kind, operator: OPERATORS[op] }, condition);
}

async function basic(p, q) {
  const v = await showSchemaModal(p, "基础信息", [
    text("name", "任务名称", q.name), optional("description", "任务描述", q.description),
    pick("category", "分类", CATEGORIES, Math.max(0, CATEGORIES.indexOf(q.category))),
    pick("mode", "目标达成规则", ["全部完成", "任一完成"], q.mode === "any" ? 1 : 0),
    toggle("auto", "满足条件自动接取", q.auto), toggle("repeatable", "允许重复接取", q.repeatable),
    int("cooldown", "重复冷却秒数", q.cooldown ?? 0), toggle("published", "保存后上架", q.published ?? true),
  ]);
  if (!v) return false;
  Object.assign(q, v, { category: CATEGORIES[v.category], mode: v.mode ? "any" : "all" });
  return true;
}

const commandList = (p, title, commands) => editList(p, title, commands, s => s,
  async old => (await showSchemaModal(p, title, [text("cmd", "以玩家身份执行，@s 为本人", old)]))?.cmd);

async function editRewards(p, r) {
  while (p.isValid) {
    const i = await menu(p, "任务奖励", formatQuestRewards(r),
      ["数值奖励", "物品奖励", "记分板奖励", "增删标签", "命令奖励"]);
    if (i === undefined) return;
    if (i === 0) {
      const fields = Object.entries(NUMERIC_REWARDS).map(([k, v]) => int(k, v, r[k] ?? 0));
      Object.assign(r, await showSchemaModal(p, "数值奖励", fields));
    }
    if (i === 1) await editList(p, "物品奖励", r.items ??= [], e => e.item + " × " + e.amount,
      e => showSchemaModal(p, "物品", [text("item", "物品 ID（默认手持）", e?.item ?? held(p)),
        int("amount", "数量", e?.amount ?? 1, 1, 255), optional("label", "显示名称", e?.label)]));
    if (i === 2) await editList(p, "记分板奖励", r.scores ??= [], e => e.objective + " " + e.amount,
      e => showSchemaModal(p, "记分板", [text("objective", "已存在的记分板", e?.objective), signed("amount", "增减值", e?.amount ?? 1)]));
    if (i === 3) await editList(p, "标签", r.tags ??= [], e => (e.remove ? "移除 " : "添加 ") + e.tag,
      e => showSchemaModal(p, "标签", [text("tag", "标签名", e?.tag), toggle("remove", "移除标签", e?.remove)]));
    if (i === 4) await commandList(p, "命令奖励", r.commands ??= []);
  }
}

function preview(q) {
  return [q.description, q.category + (q.repeatable ? " · 重复冷却 " + (q.cooldown ?? 0) + " 秒" : " · 一次性"),
    "接取条件：" + (q.conditions.map(goalLabel).join("、") || "无"),
    q.mode === "any" ? "任一目标" : "全部目标", ...q.objectives.map(goalLabel),
    "奖励：" + formatQuestRewards(q.rewards)].join("\n");
}

async function editQuest(p, source) {
  const q = source ? copy(source) : { conditions: [], objectives: [], rewards: {} };
  if (!source && !await basic(p, q)) return;
  while (p.isValid) {
    try {
      const options = ["基础信息", "接取条件", "任务目标", "任务奖励", "事件命令", "预览任务",
        "复制为新草稿", q.published ? "保存并上架" : "保存为下架"];
      if (q.id) options.push(source.published ? "立即下架" : "立即上架", "§c删除任务");
      const i = await menu(p, q.name + (q.id ? " #" + q.id : " · 新草稿"), preview(q), options);
      if (i === undefined) return;
      if (i === 0) await basic(p, q);
      if (i === 1 || i === 2) await editList(p, options[i], i === 1 ? q.conditions : q.objectives,
        goalLabel, old => objective(p, i === 1, old));
      if (i === 3) await editRewards(p, q.rewards);
      if (i === 4) {
        const names = ["接取时", "首次达成时", "领奖时"];
        const index = await menu(p, "事件命令", "放弃重接会重新触发接取命令。", names);
        if (index !== undefined) await commandList(p, names[index], q[["onAccept", "onComplete", "onClaim"][index]] ??= []);
      }
      if (i === 5) await menu(p, q.name, preview(q), ["返回"]);
      if (i === 6) {
        delete q.id;
        delete q.version;
        q.name += "（副本）";
      }
      if (i >= 7) {
        if (i === 9 && !await confirm(p, "删除后所有玩家的进行中任务将取消，保留领奖历史。")) continue;
        if (i === 8 && !await confirm(p, "仅变更上架状态，本页未保存的编辑将丢弃。", options[i])) continue;
        const draft = i === 8 ? { ...source, published: !source.published } : q;
        request(p, i === 9 ? "delete" : "save", { draft, id: q.id, expected: q.version });
        p.sendMessage("§a任务已更新。");
        return;
      }
    } catch (e) { p.sendMessage("§c" + e.message); }
  }
}

export async function openQuestEditor(p) {
  while (p.isValid) {
    const { mains, sides } = request(p, "list");
    const live = sides.filter(q => q.published);
    const i = await menu(p, "任务编辑器", "主线 " + mains.length + " · 支线 " + sides.length,
      ["查看主线（只读）", "＋ 创建支线", "已上架 " + live.length, "已下架 " + (sides.length - live.length)]);
    if (i === undefined) return;
    if (i === 1) { await editQuest(p); continue; }
    const list = i === 0 ? mains : sides.filter(q => q.published === (i === 2));
    const j = await menu(p, i === 0 ? "主线任务" : "支线管理", list.length ? "选择任务" : "暂无任务",
      list.map(q => "#" + q.id + " " + q.name));
    if (j === undefined) continue;
    const q = list[j];
    if (i === 0) await menu(p, q.name, [q.chapterName, q.description,
      ...q.stages.map(s => s.id + " · " + s.type + " " + (s.description ?? "")), formatQuestRewards(q.rewards)].join("\n"), ["返回"]);
    else await editQuest(p, q);
  }
}
