import { world } from "@minecraft/server";
import { eventBus } from "../core/event-bus.js";
import { CRAFT_MANA_PARTICLE } from "../data/crafting.js";

const views = new Map();
const number = value => Number(value.toFixed(2));
const guides = new Map();
export function showCraftGuide(id, lines) {
  if (lines) guides.set(id, lines.join("\n"));
  else guides.delete(id);
}

export function productList(products, count = 1, limit = 4) {
  const text = products.slice(0, limit).map(([name, n]) => name + "×" + n * count).join("、");
  return text + (products.length > limit ? " 等" + products.length + "项" : "");
}

function bar(ratio) {
  const n = Math.min(10, Math.floor(ratio * 10));
  return "§b" + "█".repeat(n) + "§8" + "█".repeat(10 - n) + " §f" + number(ratio * 100) + "%";
}

const colors = { empty: "§8□", ok: "§a■", missing: "§c■", wrong: "§c■", extra: "§c■", short: "§e■" };
const bookHint = "§e潜行查看配方";

export function craftHud(id) {
  if (guides.has(id)) return guides.get(id);
  const v = views.get(id);
  if (!v) return;
  if (v.error) return "§e[合成] " + v.error;
  if (v.busy) {
    if (v.review) return "§c批次 #" + v.id + " 待管理员核实";
    return "§6" + v.name + (v.age < v.duration ? " · 合成中\n" + bar(v.age / v.duration) : " · 结算中");
  }
  if (v.empty) {
    const progress = v.category ? v.category + " " + v.level + "级  " + (v.next ? "经验 " + v.exp + "/" + v.next : "已满级") : "";
    return ["§6" + v.station + " §7· " + v.size + " 个配方", progress && "§f" + progress,
      v.mana && "§b剩余储灵 " + number(v.mana), "§f请放入材料  " + bookHint].filter(Boolean).join("\n");
  }
  if (v.cells) {
    const cell = v.cells[v.slot];
    const action = cell === "extra" ? "请清空" : (cell === "wrong" ? "换成 " : cell === "short" ? "还差 " : "放入 ") + v.item + "×" + v.amount;
    return ["§6" + v.name + (v.selected ? " §7· 已选择" : " §7· 推荐摆法"),
      ...[0, 3, 6].map(i => v.cells.slice(i, i + 3).map(c => colors[c]).join(" ")),
      (cell === "short" ? "§e" : "§c") + "第" + (v.slot + 1) + "格 " + action, bookHint].join("\n");
  }
  const prompt = v.gap
    ? v.full ? "§c储灵已满，请减少材料" : !v.remaining ? "§c自身灵力不足，请先回灵" : "§e低头注灵 · 距启动还差 " + Math.ceil(v.gap * 100) / 100
    : v.armed ? "§a抬头合成" + (!v.full && v.remaining && v.canBoost ? " §7· 继续注灵可提高成功率" : "") : "§e先低头，再抬头合成";
  return ["§6" + v.name + " §f" + v.count + " 份 §7· " + v.level + "级",
    "§a全部成功可得 " + productList(v.products, v.count, 3),
    "§b储灵 " + number(v.mana) + "/" + number(v.demand) + " §7· 每份 " + v.cost + " · 自身 " + number(v.remaining),
    bar(v.ratio) + (v.gap ? "" : " §a成功率 " + number(v.chance) + "%"), prompt].join("\n");
}

function effect(work, spec, tick, budget) {
  if (budget && budget.effects-- <= 0) return;
  const dimension = world.getDimension(work.dimension);
  if (!dimension.isChunkLoaded(work)) return;
  let height = 1.05;
  try {
    const above = dimension.getBlock({ x: work.x, y: work.y + 1, z: work.z });
    if (above?.typeId === "minecraft:respawn_anchor") height = 2.05;
  } catch { /* 容器位于建造高度上限时，仍以容器顶面为准。 */ }
  const position = {
    x: work.x + 0.5, z: work.z + 0.5,
    y: work.y + height + (spec.dy ?? 0) + (spec.rise ?? 0) * tick / (spec.interval ?? 1),
  };
  try {
    dimension.spawnParticle(spec.particle, position);
    if (spec.sound) dimension.playSound(spec.sound, position, { volume: spec.volume, pitch: spec.pitch });
  } catch (error) {
    console.warn("[合成演出] " + JSON.stringify(work) + " " + spec.particle + " " + error);
  }
}

export function initCraftingView(hint) {
  eventBus.on("craft:view", ({ id, view }) => {
    if (view) views.set(id, view);
    else views.delete(id);
  });
  eventBus.on("craft:inject", ({ work, budget }) => effect(work, { particle: CRAFT_MANA_PARTICLE }, 0, budget));
  eventBus.on("craft:frame", ({ work, animation, tick, budget }) => {
    for (const track of animation.tracks) {
      if (tick >= track.start && tick <= track.end && (tick - track.start) % (track.interval ?? 1) === 0) {
        effect(work, track, tick, budget);
      }
    }
  });
  eventBus.on("craft:result", ({ work, player, animations, wins, losses, products, moreProducts, category, xp, budget }) => {
    if (player) hint(player.id, [
      "§6" + (category ?? "合成") + "完成  §a成功×" + wins + "  §c失败×" + losses,
      ...(products ?? []).map(([name, n]) => "§f" + name + "×" + n),
      moreProducts && "§7另有其他产物",
      xp && "§e" + category + "经验 +" + xp,
    ].filter(Boolean).join("\n"), 3000);
    const played = new Set();
    for (const spec of [wins && animations.success, losses && animations.failure]) {
      if (!spec || played.has(spec.name)) continue;
      played.add(spec.name);
      effect(work, spec, 0, budget);
    }
  });
}
