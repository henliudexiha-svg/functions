import { eventBus } from "../core/event-bus.js";
import { CRAFT_DEFAULTS, TEST_RECIPE } from "../data/crafting.js";
import { stations } from "./crafting-stations.js";
import { recipes, setCraft, estimate } from "./crafting-recipes.js";
import { qualities } from "./crafting-quality.js";
import {
  menu, request, text, coords, position, dimensionHint, showSchemaModal, int, nextId, confirm, animationForm, fmt,
} from "./crafting-controls.js";
export { openQualityEditor } from "./held-quality-editor.js";

async function crafts(ctx) {
  const { player, config } = ctx;
  const list = config.crafts;
  const i = await menu(player, "工艺与等级", "同一工艺下的配方共用经验和升级规则。", [
    ...list.map(c => c.name + " · 最高 " + (c.levels.length + 1) + " 级"), "＋ 添加工艺",
  ]);
  if (i === undefined) return;
  const c = list[i] ?? { id: nextId(list, "craft_"), levels: TEST_RECIPE.levels };
  const basic = await showSchemaModal(player, "工艺设置", [
    text("name", "工艺名称", c.name), int("max", "等级上限", c.levels.length + 1, 1),
  ], "下一步");
  if (!basic) return;
  if (list.some(other => other !== c && other.name === basic.name)) throw new Error("工艺名称已存在");
  const affected = config.recipes.filter(r => r.progress === c.id);
  if (affected.some(r => r.minLevel > basic.max)) throw new Error("请先降低相关配方的最低等级");
  // 分页录入，避免一次构造很长的表单。
  const levels = [];
  while (levels.length < basic.max - 1) {
    const count = Math.min(10, basic.max - 1 - levels.length);
    const fields = Array.from({ length: count }, (_, n) => {
      const j = n + levels.length;
      return int("xp" + j, (j + 1) + " → " + (j + 2) + " 级所需经验", c.levels[j] ?? c.levels[c.levels.length - 1] ?? 100, 1);
    });
    const values = await showSchemaModal(player, basic.name + " · 升级经验", fields,
      levels.length + count === basic.max - 1 ? "保存" : "下一页");
    if (!values) return;
    levels.push(...fields.map(f => values[f.key]));
  }
  Object.assign(c, { name: basic.name, levels });
  list[i] = c;
  for (const r of affected) setCraft(r, c);
  ctx.save();
}

async function animations(ctx) {
  const { player, config } = ctx;
  const i = await menu(player, "动画管理", "可独立设置合成过程、成功和失败动画。\n试播前请站在已启用的丹炉站位上，或对准丹炉容器或炉顶重生锚。", [
    "丹炉试播", ...config.recipes.map(r => r.name),
  ]);
  if (i === undefined) {
    ctx.page = undefined;
    return;
  }
  const r = config.recipes[i - 1];
  if (!r) return animationForm(player, TEST_RECIPE.animations, true);
  const op = await menu(player, r.name, "仅试播粒子和音效，不消耗材料。", ["设置动画", "试播当前动画"]);
  if (op === undefined) return;
  const v = await animationForm(player, { ...r.animations, useAnchor: r.useAnchor }, op === 1);
  if (v) { Object.assign(r, v); ctx.save(); }
}

function report(data) {
  const phase = { process: "合成中", rewards: "结算中" };
  const lines = [];
  for (const { work, mana, batch: b } of data.states) {
    const status = !b ? "储灵 " + fmt(mana) : b.pending || b.phase === "prepare" ? "§c待核实" : phase[b.phase];
    lines.push("§b" + coords(work) + "  " + status);
    if (b) lines.push("§f" + b.name + " · " + b.recipe.name + " " + b.count + "份 · 已掉落 " + (b.spawned ?? 0) + " 组");
  }
  for (const [key, message] of data.warnings) lines.push("§c" + key + " " + message);
  for (const r of data.history) {
    const materials = r.cost.filter(Boolean).map(([id, name, amount]) => (name || id) + "×" + amount).join("、");
    lines.push("§6#" + r.id + " " + r.player + " · " + (r.recipeName ?? r.recipe) + "  " + coords(r.work),
      "§f消耗 " + materials + " · 灵力 " + fmt(r.mana),
      "§a成功 " + r.wins + " §c失败 " + r.losses + " §f掉落 " + r.drops + " 组 · " + (r.credit === "paid" ? "经验 +" + r.xp : "离线未发经验"),
      "§7命令 " + r.commands + " 条 · 失败 " + r.failed.length + " 条");
  }
  return lines.join("\n") || "尚无记录";
}

async function settings(ctx) {
  const { player, config, version } = ctx;
  const op = await menu(player, "系统设置", "当前配置 v" + version, [
    "工艺与等级", "注灵参数", "共用样品恢复点", "运行记录与异常", "合成试算", "配置备份与导入",
  ]);
  if (op === undefined) ctx.page = undefined;
  if (op === 0) await crafts(ctx);
  if (op === 1) {
    const s = config.settings;
    const v = await showSchemaModal(player, "注灵参数", [
      text("down", "低头角度（1–90）", s.down), text("up", "抬头角度（1–90）", -s.up),
      int("perRefresh", "每次最多消耗灵力", s.perRefresh, 1), text("capacity", "单台储灵上限", s.capacity),
    ], "保存");
    if (!v) return;
    config.settings = { down: Number(v.down), up: -Number(v.up), perRefresh: v.perRefresh, capacity: Number(v.capacity) };
    ctx.save();
  }
  if (op === 2) {
    const v = await showSchemaModal(player, "样品恢复点", [
      text("restore", "常加载区隔离空气格 x y z [维度]\n" + dimensionHint, coords(config.restore)),
    ], "保存");
    if (!v) return;
    config.restore = position(v.restore);
    ctx.save();
  }
  if (op === 3) await menu(player, "运行记录与异常", report(request(player, "read")), ["返回"]);
  if (op === 4) {
    if (!config.recipes.length) throw new Error("请先创建配方");
    const i = await menu(player, "合成试算", "只读预览，不扣材料。", config.recipes.map(r => r.name));
    if (i !== undefined) await estimate(ctx, config.recipes[i]);
  }
  if (op === 5) {
    const v = await showSchemaModal(player, "配置备份与导入", [
      text("file", "复制备份或粘贴可信配置。导入会重新读取本世界模板。", JSON.stringify({ version, config })),
    ], "检查导入");
    if (!v) return;
    const imported = JSON.parse(v.file).config;
    if (!Array.isArray(imported?.stations) || !Array.isArray(imported.recipes)) throw new Error("无效的合成配置");
    if (await confirm(player, "替换现有配置？包含 " + imported.stations.length + " 类台和 " + imported.recipes.length + " 个配方，可能包含命令。", "校验并导入")) {
      request(player, "publish", { expected: version, config: imported });
      player.sendMessage("§a已导入合成配置");
    }
  }
}

const pages = [stations, recipes, qualities, animations, settings];
export async function openCraftingEditor(player) {
  const id = player.id;
  request(player, "editing");
  try {
    // 每次操作从当前版本取独立副本，取消或校验失败时不保留中间改动。
    const ctx = { player, save(query = {}) {
      const { version } = request(player, "save", { expected: ctx.version, config: ctx.config, query });
      ctx.version = version;
      player.sendMessage("§a合成设置已保存");
    } };
    while (player.isValid) {
      const { config, version } = request(player, "config");
      if (!config.crafts) {
        config.crafts = JSON.parse(JSON.stringify(CRAFT_DEFAULTS.crafts));
        for (const r of config.recipes) {
          const c = { id: r.progress, name: r.category, levels: r.levels };
          const i = config.crafts.findIndex(t => t.id === c.id);
          config.crafts[i < 0 ? config.crafts.length : i] = c;
        }
      }
      Object.assign(ctx, { config, version });
      if (ctx.page === undefined) {
        ctx.id = undefined;
        ctx.page = await menu(player, "自定义合成",
          config.stations.length + " 类合成台 · 已登记 " + config.stations.reduce((sum, s) => sum + s.positions.length, 0) +
          " 座 · " + config.recipes.length + " 个配方\n保存后自动校验并生效。",
          ["合成台管理", "配方管理", "品质管理", "动画管理", "系统设置"], false);
        if (ctx.page === undefined) return;
      } else {
        try { await pages[ctx.page](ctx); }
        catch (error) {
          if (!player.isValid) return;
          await menu(player, "操作未完成", "§c" + error.message, ["返回"]);
          ctx.id = undefined;
          ctx.page = undefined;
        }
      }
    }
  } finally { eventBus.emit("craft:resume", { id }); }
}
