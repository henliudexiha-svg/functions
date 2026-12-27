import { TEST_RECIPE, ratesFor } from "../data/crafting.js";
import { layoutText } from "./crafting-book.js";
import { productList } from "./crafting-view.js";
import {
  menu, request, text, coords, position, dimensionHint, showSchemaModal, toggle, fmt, nextId, confirm,
  capture, int, pick, animationForm, title,
} from "./crafting-controls.js";

function detect(player, query) {
  try { return request(player, "template", { query }); }
  catch (error) { return { hint: error.message.replace(/^Error: /, "") }; }
}

async function chooseTemplate(player, recipe) {
  let sample = detect(player, recipe && { material: recipe.material, failed: recipe.failed ?? null });
  while (player.isValid) {
    const valid = !sample.hint;
    const body = valid ? [
      "材料 " + coords(sample.material), layoutText(sample.grid),
      "§a成功  " + productList(sample.success, 1, 27),
      "§7失败  " + (sample.failed ? coords(sample.failed) + "  " : "") + (productList(sample.failure, 1, 27) || "无产物"),
    ].join("\n") : "§e" + sample.hint + "\n§f最下层摆一份材料，上方两格放成品箱，中间可选失败箱。";
    const op = await menu(player, "材料与产物", body, [
      ...(valid ? [recipe ? "保存并更新样品" : "确认并继续"] : []), "现场选择材料容器", "手填坐标或指定失败箱",
    ]);
    if (op === undefined) return;
    if (valid && op === 0) return sample;
    if (op === Number(valid)) {
      const chosen = await capture(player, "选择材料容器", () => {
        const s = detect(player);
        return s.hint ? { lines: ["§e" + s.hint] } : { value: s, lines: [
          "§f材料 " + coords(s.material), "§a成功 " + productList(s.success), "§7失败 " + (productList(s.failure) || "无产物"),
        ] };
      }, value => ({ done: true, value }));
      if (chosen) sample = chosen;
    } else {
      const values = await showSchemaModal(player, "模板位置", [
        text("material", "材料容器 x y z [维度]\n" + dimensionHint, coords(sample.material ?? recipe?.material)),
        pick("mode", "失败产物", ["自动读取上方一格", "无产物", "指定其他容器"]),
        { key: "failed", type: "text", label: "指定失败容器时填写", defaultValue: coords(sample.failed ?? recipe?.failed) },
      ], "预览");
      if (!values) continue;
      sample = detect(player, { material: position(values.material),
        failed: values.mode === 0 ? undefined : values.mode === 1 ? null : position(values.failed) });
    }
  }
}

export function setCraft(r, craft) {
  Object.assign(r, { category: craft.name, progress: craft.id, levels: [...craft.levels] });
  if (r.rateRule) r.rates = ratesFor(r.rateRule, r.levels);
}

async function basic(ctx, recipe) {
  const { player, config } = ctx;
  const sample = recipe ? undefined : await chooseTemplate(player);
  if (!recipe && !sample) return;
  const r = recipe ?? { ...TEST_RECIPE, id: nextId(config.recipes, "recipe_"), name: sample.success[0][0].slice(0, 64),
    material: sample.material, failed: sample.failed };
  const values = await showSchemaModal(player, recipe ? "基础设置" : "新建配方", [
    text("name", "配方名称", r.name),
    pick("craft", "所属工艺", config.crafts.map(c => c.name), Math.max(0, config.crafts.findIndex(c => c.id === r.progress))),
    text("cost", "每份灵力", r.cost),
    ...(!recipe ? [text("base", "基础成功率 %", r.rates[0])] : []),
    int("min", "最低等级", r.minLevel, 1),
    ...(!config.restore ? [text("restore", "首次设置 · 共用样品恢复点 x y z [维度]\n请预留常加载、远离红石和容器的空气格\n" + dimensionHint,
      coords({ ...r.material, y: r.material.y + 4 }))] : []),
  ], "保存");
  if (!values) return;
  if (config.recipes.some(other => other !== r && other.name === values.name)) throw new Error("已有同名配方");
  Object.assign(r, { name: values.name, cost: Number(values.cost), minLevel: values.min });
  if (!recipe) r.rateRule = { base: Number(values.base), step: 0, cap: 100 };
  setCraft(r, config.crafts[values.craft]);
  if (values.restore) config.restore = position(values.restore);
  if (!recipe) config.recipes.push(r);
  ctx.save(recipe ? {} : { template: r.id });
  ctx.id = r.id;
}

async function rates(ctx, r) {
  const { player } = ctx;
  const i = await menu(player, "成功率设置", "从 1 级起  " + r.rates.map(n => n + "%").join(" / "), ["简单模式", "逐级自定义"]);
  if (i === 0) {
    const rule = r.rateRule ?? { base: r.rates[0], step: 0, cap: 100 };
    const v = await showSchemaModal(player, "简单模式", [
      text("base", "基础成功率 %", rule.base), text("step", "每级提升（百分点）", rule.step), text("cap", "成功率上限 %", rule.cap),
    ], "保存");
    if (!v) return;
    r.rateRule = { base: Number(v.base), step: Number(v.step), cap: Number(v.cap) };
    r.rates = ratesFor(r.rateRule, r.levels);
  } else if (i === 1) {
    const fields = Array.from({ length: r.levels.length + 1 }, (_, n) =>
      text("r" + n, (n + 1) + " 级成功率 %", r.rates[Math.min(n, r.rates.length - 1)]));
    const v = await showSchemaModal(player, "逐级自定义", fields, "保存");
    if (!v) return;
    delete r.rateRule;
    r.rates = fields.map(f => Number(v[f.key]));
  } else return;
  ctx.save();
}

async function experience(ctx, r) {
  const fields = [int("min", "最低等级", r.minLevel, 1, r.levels.length + 1), int("level", "配方等级", r.recipeLevel, 1)];
  for (const [side, label] of [["success", "成功"], ["failure", "失败"]]) {
    const xp = r[side].xp;
    fields.push(int(side + "Min", label + "经验下限", xp[0] ?? xp), int(side + "Max", label + "经验上限", xp[1] ?? xp));
  }
  fields.push(toggle("scale", "品质受工艺等级影响", r.scaleQuality));
  const v = await showSchemaModal(ctx.player, "等级与经验", fields, "保存");
  if (!v) return;
  Object.assign(r, { minLevel: v.min, recipeLevel: v.level, scaleQuality: v.scale });
  for (const side of ["success", "failure"]) r[side] = { ...r[side], xp: [v[side + "Min"], v[side + "Max"]] };
  ctx.save();
}

async function rewards(ctx, r) {
  const { player } = ctx;
  const side = ["success", "failure"][await menu(player, "特殊奖励", "每份最多触发一条命令，以操作者身份在台上执行。", ["成功奖励", "失败奖励"])];
  if (!side) return;
  const list = r[side].commands;
  const i = await menu(player, "命令池", "总概率不能超过 100%", [...list.map(c => c.name + " · " + c.chance + "%"), "＋ 添加命令"]);
  if (i === undefined) return;
  const c = list[i];
  const v = await showSchemaModal(player, "奖励命令", [
    text("name", "名称", c?.name), text("chance", "触发概率 %", c?.chance ?? 100), text("command", "命令", c?.command),
    ...(c ? [toggle("remove", "删除此命令")] : []),
  ], "保存");
  if (!v) return;
  if (v.remove) list.splice(i, 1);
  else list[i] = { name: v.name, chance: Number(v.chance), command: v.command };
  ctx.save();
}

export async function estimate(ctx, r) {
  const stations = ctx.config.stations.filter(s => s.recipeIds.includes(r.id));
  const { player } = ctx;
  const { current } = request(player, "current", { query: { recipeId: r.id } });
  let query = current && current.level >= r.minLevel ? current : { recipeId: r.id, stationId: stations[0]?.id, count: 1, level: r.minLevel, mana: r.cost };
  while (player.isValid) {
    const result = request(player, "estimate", { query });
    const rewards = side => [].concat(r[side].xp).join("～");
    const body = [
      query === current ? "§a已读取当前台内材料与储灵§r" : "§7按所选参数试算§r",
      (stations.length ? title(stations.find(s => s.id === query.stationId)) : "无合成台加成") + " · " + query.level + "级 · " + query.count + "份",
      "§b储灵 " + query.mana + "/" + result.demand + " · 注灵 " + fmt(result.ratio * 100) + "%",
      result.gap ? "§c距启动还差 " + fmt(result.gap) : "§a成功率 " + fmt(result.chance) + "%",
      ...result.cost.map(([slot, name, n]) => "§f第" + slot + "格 " + name + "×" + n),
      "§a全部成功 " + productList(result.success, query.count, 27) + " · 每份经验 " + rewards("success"),
      "§7全部失败 " + (productList(result.failure, query.count, 27) || "无产物") + " · 每份经验 " + rewards("failure"),
      ...result.quality.map(q => "§b" + q.name + " " + fmt(q.base) + "% → " + fmt(q.adjusted) + "%"),
    ];
    if (await menu(player, "合成预览 · 不扣材料", body.join("\n"), ["调整试算参数", "返回"]) !== 0) return;
    const v = await showSchemaModal(player, "试算参数", [
      ...(stations.length ? [pick("station", "合成台", stations.map(title), stations.findIndex(s => s.id === query.stationId))] : []),
      int("level", "工艺等级", query.level, r.minLevel), int("count", "份数", query.count, 1), text("mana", "有效储灵", query.mana),
    ]);
    if (!v) return;
    query = { recipeId: r.id, stationId: stations[v.station]?.id, level: v.level, count: v.count, mana: Number(v.mana) };
  }
}

export async function recipes(ctx) {
  const { player, config } = ctx;
  const r = config.recipes.find(r => r.id === ctx.id);
  if (!r) {
    const i = await menu(player, "配方管理", "准星对准材料容器，上方两格放成品，中间可放失败产物。", [
      "＋ 新建配方", ...config.recipes.map(r => r.name + " · " + r.category),
    ]);
    if (i === undefined) ctx.page = undefined;
    else if (i === 0) await basic(ctx);
    else ctx.id = config.recipes[i - 1].id;
    return;
  }
  const bound = config.stations.filter(s => s.recipeIds.includes(r.id)).map(title);
  const op = await menu(player, r.name, r.category + " " + r.minLevel + "级 · 每份灵力 " + r.cost + "\n" +
    (bound.length ? "已绑定 " + bound.join("、") : "§e请前往合成台管理绑定配方"),
    ["基础设置", "材料与产物", "等级与经验", "成功率设置", "特殊奖励", "动画设置", "合成预览", "§c删除配方"]);
  if (op === undefined) ctx.id = undefined;
  if (op === 0) await basic(ctx, r);
  if (op === 1) {
    const sample = await chooseTemplate(player, r);
    if (!sample) return;
    Object.assign(r, { material: sample.material, failed: sample.failed });
    ctx.save({ template: r.id });
  }
  if (op === 2) await experience(ctx, r);
  if (op === 3) await rates(ctx, r);
  if (op === 4) await rewards(ctx, r);
  if (op === 5) {
    const v = await animationForm(player, { ...r.animations, useAnchor: r.useAnchor });
    if (v) { Object.assign(r, v); ctx.save(); }
  }
  if (op === 6) await estimate(ctx, r);
  if (op === 7 && await confirm(player, "删除 " + r.name + " 并解除所有合成台的绑定？")) {
    config.recipes.splice(config.recipes.indexOf(r), 1);
    for (const s of config.stations) s.recipeIds = s.recipeIds.filter(id => id !== r.id);
    ctx.save();
    ctx.id = undefined;
  }
}
