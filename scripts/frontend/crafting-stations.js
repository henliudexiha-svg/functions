import { STATION_DEFAULTS } from "../data/crafting.js";
import {
  menu, request, text, coords, position, dimensionHint, showSchemaModal, toggle, fmt, title, nextId, confirm, capture,
} from "./crafting-controls.js";

async function parameters(ctx, station) {
  const { player, config } = ctx;
  const values = await showSchemaModal(player, station ? "修改参数" : "新建合成台", [
    text("name", "合成台名称", station && title(station)),
    text("bonus", "成功率加成 %", station?.bonus ?? 0),
    text("efficiency", "灵力效率 %", station ? fmt(station.efficiency * 100) : 100),
    ...(station ? [toggle("enabled", "启用", station.enabled)] : []),
  ], "保存");
  if (!values) return;
  if (config.stations.some(s => s !== station && title(s) === values.name)) throw new Error("已有同名合成台");
  if (!station) {
    station = { ...STATION_DEFAULTS, id: nextId(config.stations, "station_"), positions: [], recipeIds: [] };
    config.stations.push(station);
  }
  Object.assign(station, values, { bonus: Number(values.bonus), efficiency: Number(values.efficiency) / 100 });
  ctx.save();
  ctx.id = station.id;
}

function savePosition(ctx, station, pair) {
  station.positions.push(pair);
  ctx.save();
  return "§a" + title(station) + " 已保存第 " + station.positions.length + " 座 · 站位 " + coords(pair.stand);
}

async function register(ctx, station) {
  const { player, config } = ctx;
  const before = station.positions.length;
  await capture(player, title(station) + " · 登记位置", () => {
    const { pair, hint, stand, work } = request(player, "station-position", { config });
    return { value: pair, lines: [
      (pair || stand ? "§a✔ " : "§c✘ ") + "脚下下界合金块  " + coords(pair?.stand ?? stand),
      (pair || work ? "§a✔ " : "§c✘ ") + "准星投掷器或发射器  " + coords(pair?.work ?? work),
      (hint ? "§e" + hint + "  " : "") + "§f已登记 " + station.positions.length + " 座",
    ] };
  }, pair => {
    return { message: savePosition(ctx, station, pair) + " · 长按结束" };
  });
  if (player.isValid && station.positions.length === before) {
    player.sendMessage("§e未新增位置。点按潜行并松开才会登记，长按只结束。也可对准容器后选择“登记当前位置”。");
  }
}

async function locations(ctx, station) {
  const { player } = ctx;
  const list = station.positions;
  const i = await menu(player, "管理位置", dimensionHint, [
    ...list.map(p => "容器 " + coords(p.work) + "\n站位 " + coords(p.stand)), "＋ 手动添加位置",
  ]);
  if (i === undefined) return;
  const p = list[i];
  if (p) {
    const op = await menu(player, "容器 " + coords(p.work), "站位 " + coords(p.stand), ["修改坐标", "§c移除此位置"]);
    if (op === undefined) return;
    if (op === 1) {
      if (!await confirm(player, "移除容器 " + coords(p.work) + " 对应的站位？")) return;
      list.splice(i, 1);
      return ctx.save();
    }
  }
  const values = await showSchemaModal(player, "合成台坐标", [
    text("work", "投掷器或发射器 x y z [维度]\n" + dimensionHint, coords(p?.work)),
    text("stand", "下界合金块 x y z [维度]", coords(p?.stand)),
  ], "保存");
  if (!values) return;
  list[i] = { work: position(values.work), stand: position(values.stand) };
  ctx.save();
}

export async function stations(ctx) {
  const { player, config, id } = ctx;
  const station = config.stations.find(s => s.id === id);
  if (!station) {
    const i = await menu(player, "合成台管理", "同类合成台共用配方，分别储灵。", [
      "＋ 新建合成台", ...config.stations.map(s => title(s) + (s.positions.length ? " · " + s.positions.length + " 座" : " · §c未登记位置§r") + (s.enabled ? "" : "（停用）")),
    ]);
    if (i === undefined) ctx.page = undefined;
    else if (i === 0) await parameters(ctx);
    else ctx.id = config.stations[i - 1].id;
    return;
  }
  let detected;
  try { detected = request(player, "station-position", { config }); }
  catch (error) { detected = { hint: "自动识别失败，可从管理位置手填坐标。 " + error.message }; }
  const { pair, hint } = detected;
  const options = ["连续登记位置", "管理位置", "绑定配方", "修改参数", "§c删除此类"];
  if (pair) options.unshift("§a登记当前位置");
  const selected = await menu(player, title(station), [
    "已登记 " + station.positions.length + " 座 · 已绑定 " + station.recipeIds.length + " 个配方",
    "成功率加成 " + station.bonus + "% · 灵力效率 " + fmt(station.efficiency * 100) + "%",
    !station.enabled ? "§c已停用" : !station.positions.length ? "§c尚无站位，玩家无法使用。请先登记位置。"
      : !station.recipeIds.length ? "§e请绑定配方后使用" : "§a已启用，退出编辑器后可使用",
    pair ? "§f当前站位 " + coords(pair.stand) + "\n容器 " + coords(pair.work) : "§7" + hint,
  ].join("\n"), options);
  if (selected === undefined) { ctx.id = undefined; return; }
  if (pair && selected === 0) {
    player.sendMessage(savePosition(ctx, station, pair));
    return;
  }
  const op = selected - (pair ? 1 : 0);
  if (op === 0) await register(ctx, station);
  if (op === 1) await locations(ctx, station);
  if (op === 2) {
    if (!config.recipes.length) throw new Error("请先到配方管理创建配方");
    const values = await showSchemaModal(player, title(station) + " · 绑定配方",
      config.recipes.map((r, i) => toggle("r" + i, r.name + " · " + r.category, station.recipeIds.includes(r.id))), "保存");
    if (!values) return;
    station.recipeIds = config.recipes.filter((_, i) => values["r" + i]).map(r => r.id);
    ctx.save();
  }
  if (op === 3) await parameters(ctx, station);
  if (op === 4 && await confirm(player, "删除 " + title(station) + " 的全部 " + station.positions.length + " 处登记？配方会保留。")) {
    config.stations.splice(config.stations.indexOf(station), 1);
    ctx.save();
    ctx.id = undefined;
  }
}
