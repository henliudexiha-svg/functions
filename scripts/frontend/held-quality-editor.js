import { QUALITY_COLORS, qualityColor, plainText } from "../data/item-display.js";
import { showSchemaModal } from "./form-engine.js";
import { menu, request, text } from "./crafting-controls.js";

async function editBaseValues(player, name, attributes) {
  const fields = attributes.flatMap(({ id, label, unit, base, min, max, prefix }) => {
    const field = { type: "int", required: true, min, max };
    const title = label + (prefix ? "分母" : "") + (unit ? "（" + unit + "）" : "");
    if (Array.isArray(base)) return base.map((n, i) => ({
      ...field, key: id + i, label: title + (i ? "上限" : "下限"), defaultValue: n,
    }));
    return [{ ...field, key: id, label: title, defaultValue: base }];
  });
  const inputs = await showSchemaModal(player, "自定义基础属性 · " + name, fields, "保留品质，应用到手中整组");
  if (!inputs) return;
  return Object.fromEntries(attributes.map(({ id, base }) =>
    [id, Array.isArray(base) ? [inputs[id + "0"], inputs[id + "1"]] : inputs[id]]));
}

export async function openQualityEditor(player) {
  const { stamp, name, amount, linked, current, tiers, kind, attributes } = request(player, "quality-read");
  const options = tiers.map(t => {
    const labels = attributes.filter(a => t.attributes.includes(a.id)).map(a => a.label);
    return "设为 " + qualityColor(t.name, t.color) + plainText(t.name) + "§r" + (labels.length ? " · " + labels.join("、") + " ×" + t.multiplier : "");
  });
  const baseText = a => (a.prefix ?? "") + (Array.isArray(a.base) ? a.base.join("～") : a.base) + a.unit;
  const scalable = attributes.filter(a => !a.manualOnly);
  options.push("自定义品质", "自定义属性");
  if (current) options.push("移除品质和自定义属性，恢复原件");
  const info = [
    "§f" + name + (linked ? " §7（将修改上阵原件）" : ""),
    "§r§f§l品质: " + (current ? qualityColor(current.name, current.color) + "§l" + plainText(current.name) : "§f§l普通") + "§r",
    "§r§f§l类型: " + kind + "§r",
    ...attributes.map(a => "§r§7§l基础" + a.label + ": " + (a.base < 0 ? "§c§l" : "") + baseText(a) + "§r"),
    "§e修改手中整组物品（共 " + amount + " 件），立即生效。",
  ];
  const index = await menu(player, "手持物品品质更改器", info.join("\n"), options);
  if (index === undefined) return;
  let query;
  if (index < tiers.length) {
    query = { mode: "published", id: tiers[index].id };
  } else if (index === tiers.length) {
    const fields = [
      text("name", "品质名称（如传说）", current?.name),
      { key: "color", type: "dropdown", label: "名称、品质和属性颜色",
        options: ["按品质名称自动匹配", ...QUALITY_COLORS.map(([code, label]) => "§" + code + label + "色")],
        defaultValue: !current || current.color === qualityColor(current.name) ? 0
          : QUALITY_COLORS.findIndex(([code]) => code === current.color.slice(-1)) + 1 },
      text("multiplier", "固定倍率，按基础值计算", current?.multiplier ?? 1),
      ...scalable.map(a => ({
        key: a.id, type: "toggle", label: a.label + " · 基础 " + baseText(a),
        defaultValue: current?.attributes?.includes(a.id) ?? (scalable.length === 1 || a.id === "attack" || a.id === "defense"),
      })),
    ];
    const values = await showSchemaModal(player, "自定义品质 · " + name, fields, "应用到手中整组");
    if (!values) return;
    query = { mode: "custom", name: values.name, color: QUALITY_COLORS[values.color - 1]?.[0], multiplier: Number(values.multiplier),
      attributes: scalable.filter(a => values[a.id]).map(a => a.id) };
  } else if (index === tiers.length + 1) {
    const values = await editBaseValues(player, name, attributes);
    if (!values) return;
    query = { mode: "attributes", values };
  } else {
    query = { mode: "clear" };
  }
  const result = request(player, "quality-write", { expected: stamp, query });
  player.sendMessage("§a[品质更改器] 已更新 §f" + result.name);
}
