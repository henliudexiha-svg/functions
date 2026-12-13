import { QUALITY_COLORS, qualityColor } from "../data/item-display.js";
import { menu, request, text, showSchemaModal, pick, toggle, fmt, nextId } from "./crafting-controls.js";

function tierLabel(t, p) {
  return qualityColor(t.name, t.color) + t.name + "§r · " + fmt(p.chance) + "% · ×" + t.multiplier;
}

async function editTier(ctx, item, index) {
  const { player } = ctx;
  const { tiers, fields } = item;
  const old = tiers[index];
  const values = await showSchemaModal(player, item.name + " · 品质", [
    text("name", "品质名称", old?.name),
    pick("color", "显示颜色", ["按名称匹配", ...QUALITY_COLORS.map(([code, name]) => "§" + code + name + "色")],
      1 + QUALITY_COLORS.findIndex(([code]) => code === old?.color?.slice(-1))),
    text("weight", "品质权重", old?.weight ?? 1),
    text("multiplier", "属性倍率", old?.multiplier ?? 1),
    ...fields.map((f, i) => toggle("attr" + i, f.label + " · " + [].concat(f.base).join("～") + f.unit,
      old ? old.attributes.includes(f.id) : true)),
    ...(old ? [pick("move", "档位顺序（从低到高）", tiers.map((t, i) => "第 " + (i + 1) + " 档"), index),
      toggle("remove", "删除这一档")] : []),
  ], "预览变更");
  if (!values) return;
  const list = [...tiers];
  if (old) list.splice(index, 1);
  if (!values.remove) list.splice(values.move ?? index, 0, {
    id: old?.id ?? nextId(tiers, "tier_"), name: values.name, color: QUALITY_COLORS[values.color - 1]?.[0],
    weight: Number(values.weight), multiplier: Number(values.multiplier),
    attributes: fields.filter((_, i) => values["attr" + i]).map(f => f.id),
  });
  const query = { id: item.id, tiers: list };
  const [result] = request(player, "qualities", { query }).items;
  const summary = result.preview.flatMap((p, i) => [tierLabel(list[i], p), ...p.rows]);
  if (await menu(player, "确认品质修改", ["所有配方共用此物品的档位。", ...summary,
    ...(values.remove ? ["§c将删除 " + old.name] : [])].join("\n"), ["保存", "取消"]) !== 0) return;
  ctx.config.itemQuality ??= {};
  ctx.config.itemQuality[item.id] = list;
  ctx.save({ item: item.id });
}

export async function qualities(ctx) {
  const { player } = ctx;
  const { items } = request(player, "qualities");
  const item = items.find(s => s.id === ctx.id);
  if (!item) {
    const i = await menu(player, "品质管理", items.length ? "按物品共用，最多五档。仅显示有可调整属性的成功产物。" :
      "请先在配方中加入有可调整属性的成功产物。", [...items.map(s => s.name + " · " + (s.tiers.length ? s.tiers.length + " 档" : "未设置")), "返回"]);
    if (!items[i]) ctx.page = undefined;
    ctx.id = items[i]?.id;
    return;
  }
  const rows = item.tiers.map((t, i) => tierLabel(t, item.preview[i]));
  const op = await menu(player, item.name + " · 品质", "从低到高排列，点击档位可编辑、调序或删除。", [
    ...rows, ...(rows.length < 5 ? ["＋ 添加品质"] : []), "概率与属性预览",
  ]);
  if (op === undefined) ctx.id = undefined;
  else if (op < rows.length || (op === rows.length && rows.length < 5)) await editTier(ctx, item, op);
  else await menu(player, "基础概率与属性", item.preview.flatMap((p, i) => [rows[i], ...p.rows]).join("\n") || "未设置品质", ["返回"]);
}
