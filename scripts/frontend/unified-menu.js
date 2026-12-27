import { ItemLockMode, ItemStack, ItemTypes, system, world } from "@minecraft/server";
import { ActionFormData, MessageFormData } from "@minecraft/server-ui";
import { defeatPlayer } from "../backend/combat-service.js";
import { requestBreakthrough } from "../backend/cultivation-service.js";
import { getComputedStats, getProfile, saveProfile } from "../backend/player-state.js";
import { getQuestOverview } from "../backend/quest-service.js";
import { buyShopItem, sellAllShopItems } from "../backend/shop-service.js";
import { abandonTechnique, formatTechniqueLabel } from "../backend/technique-service.js";
import { getCurrentWeather, getWorldTime } from "../backend/world-service.js";
import { readJsonProperty } from "../core/storage.js";
import { renderUsfText } from "../core/template.js";
import { getRealm } from "../data/realms.js";
import { SHOP_BUY_ITEMS } from "../data/shop.js";
import { formatTreasureLabel } from "../data/treasures.js";
import { CommandPermissionLevel, runPlayerCommand } from "./command-router.js";
import { runFormSession, showForm } from "./form-engine.js";
import { openQuestMenu } from "./quest-menu.js";

/**
 * 统一表单主菜单（彻底替代旧版 cd.mcfunction 雪球抬头低头菜单，并整合 USF 自定义菜单）。
 * 玩家可通过热栏第 9 格菜单雪球右键或 `/gold:menu` 打开。
 */

export const MAIN_POLICY_KEY = "gold:usf_menu";
const MENU_ITEM_SLOT = 8;
const MENU_ITEM_ID = "minecraft:snowball";
const MENU_ITEM_NAME = "§d༺§f玄黄§b主菜单§d༻";
const SPAWN_LOCATION = { x: 171.1, y: 59.0, z: 263.87 };

/** 玩法解锁标签：玩家须先获得「初始化」标签，才发放菜单雪球并显示 HUD 面板 */
export const INIT_TAG = "初始化";

/** @param {import("@minecraft/server").Player} player */
export function isPlayerInitialized(player) {
  return player.hasTag(INIT_TAG);
}

/** @param {import("@minecraft/server").ItemStack | undefined} item */
function isUnifiedMenuItem(item) {
  return item?.typeId === MENU_ITEM_ID
    && item.lockMode === ItemLockMode.slot
    && item.nameTag === MENU_ITEM_NAME;
}

/** 确保玩家热栏第 9 格持有统一的菜单入口道具（雪球）；未初始化玩家不发放并清理旧雪球 */
/** @param {import("@minecraft/server").Player} player */
export function ensureMenuItem(player) {
  if (player.hasTag("jqnpc")) return;
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return;
  const current = inv.getItem(MENU_ITEM_SLOT);
  if (!isPlayerInitialized(player)) {
    if (isUnifiedMenuItem(current)) inv.setItem(MENU_ITEM_SLOT, undefined);
    return;
  }
  if (isUnifiedMenuItem(current)) return;
  const type = ItemTypes.get(MENU_ITEM_ID);
  if (!type) return;
  const stack = new ItemStack(type, 1);
  stack.nameTag = MENU_ITEM_NAME;
  stack.lockMode = ItemLockMode.slot;
  stack.keepOnDeath = true;
  inv.setItem(MENU_ITEM_SLOT, stack);
}

/** 渲染 USF 自定义策略菜单（供主菜单子入口、绑定方块、绑定 NPC 复用） */
/** @param {import("@minecraft/server").Player} player @param {any} policy @param {boolean} [preview] */
export async function showPolicyMenu(player, policy, preview = false) {
  const runCmds = (/** @type {string} */ text) => {
    if (!text?.trim() || preview) return;
    let list;
    try {
      list = JSON.parse(text);
    } catch {
      return;
    }
    if (!Array.isArray(list)) return;
    for (const cmd of list) {
      if (typeof cmd !== "string" || !cmd.trim()) continue;
      try {
        player.runCommand(cmd.trim().replace(/^\//, ""));
      } catch (error) {
        console.warn(`[Gold Menu] 命令执行失败 ${cmd}: ${error}`);
      }
    }
  };

  const render = (/** @type {string} */ text) => {
    const profile = getProfile(player);
    const { x, y, z } = player.location;
    return renderUsfText(
      text ?? "",
      {
        name: player.name,
        pos: [x, y, z].map(Math.floor).join(" "),
        dimension: player.dimension.id,
        health: String(profile.hp),
        level: String(player.level),
        count: String(world.getAllPlayers().length),
      },
      (key) => Number(/** @type {any} */ (profile)[key] ?? 0),
    );
  };

  let group = "";
  runCmds(policy.in);
  while (player.isValid) {
    const form = new ActionFormData()
      .title(policy.title || "自定义菜单")
      .body(render(policy.body || ""));
    const groups = group ? [] : Object.keys(policy.groups ?? {});
    for (const name of groups) form.button(name, policy.groups[name] || undefined);
    const buttons = (policy.things ?? [])
      .filter((/** @type {any} */ b) => b.group === group && (!b.tag || player.hasTag(b.tag)))
      .sort((/** @type {any} */ a, /** @type {any} */ b) => (b.index ?? 0) - (a.index ?? 0));
    for (const btn of buttons) form.button(btn.title, btn.custom_icon || undefined);
    const back = group && policy.operation === 0;
    form.button(back ? "返回上级" : "关闭");

    const res = await showForm(player, form);
    if (!res || res.canceled || res.selection === groups.length + buttons.length) {
      if (back) {
        group = "";
        continue;
      }
      if (!group) runCmds(policy.out);
      return;
    }
    if (res.selection === undefined) return;
    if (res.selection < groups.length) {
      group = groups[res.selection];
      continue;
    }
    const button = buttons[res.selection - groups.length];
    if (!button) return;
    if (button.type === 4) {
      await showForm(player, new ActionFormData().title(button.page_title || "提示").body(render(button.page)).button("关闭"));
    } else if (button.type === 0) {
      runCmds(button.command);
    }
    if (button.operation !== 0) return;
  }
}

/** 打开统一主菜单表单 */
/** @param {import("@minecraft/server").Player} player */
export async function openUnifiedMenu(player) {
  if (!isPlayerInitialized(player)) {
    player.sendMessage("§e尚未初始化，获得「初始化」标签后才能使用玄黄主菜单与显示面板。");
    return;
  }
  while (player.isValid) {
    const profile = getProfile(player);
    const stats = getComputedStats(player);
    const realm = getRealm(profile.realm);
    const weather = getCurrentWeather();
    const time = getWorldTime();
    const questOverview = getQuestOverview(player);

    const body = [
      `§7境界: ${realm.name}  §7修为: §f${profile.exp}/${realm.expRequired}`,
      `§c生命: §f${profile.hp}/${stats?.final.maxHealth ?? 200}  §3灵力: §f${profile.mana}/${stats?.final.maxMana ?? 0}`,
      `§b灵石: §f${profile.spiritStone}  §e耀金: §f${profile.gold}`,
      `§7第 §a${time.day} §7天 · ${weather.label}§r`,
      `§d任务: §f${questOverview.totalCount === 0 ? "暂无任务" : questOverview.current?.name ?? "主线已全部完成"}`
        + (questOverview.claimableCount > 0 ? ` §a★${questOverview.claimableCount}个可领取` : ""),
    ].join("\n");

    const customPolicy = readJsonProperty(world, MAIN_POLICY_KEY, null);
    const actions = [
      { label: "§b切换 HUD 面板", run: () => openHudSelector(player) },
      { label: "§a境界突破 / 渡劫", run: () => { requestBreakthrough(player); } },
      { label: "§d修仙档案与功法管理", run: () => openCultivationSubmenu(player) },
      { label: "§6坊市商店与一键回收", run: () => openShopSubmenu(player) },
      { label: "§d任务系统（主线/支线）", run: () => openQuestMenu(player) },
      { label: "§e返回主城", run: () => { player.teleport(SPAWN_LOCATION, { dimension: world.getDimension("overworld") }); player.sendMessage("§a已返回主城。"); } },
      { label: "§4自刎归天", run: () => confirmSuicide(player) },
    ];
    if (customPolicy) {
      actions.splice(4, 0, { label: `§f${customPolicy.title || "自定义扩展菜单"}`, run: () => showPolicyMenu(player, customPolicy) });
    }

    const form = new ActionFormData().title("§d༺§c✿§f玄黄§b༒§f纪元§c✿§d༻").body(body);
    for (const act of actions) form.button(act.label);
    form.button("§7关闭");

    const res = await showForm(player, form);
    if (!res || res.canceled || res.selection === undefined || res.selection >= actions.length) return;
    await actions[res.selection].run();
    return;
  }
}

/** @param {import("@minecraft/server").Player} player */
async function openHudSelector(player) {
  const profile = getProfile(player);
  const modes = /** @type {const} */ ([
    ["personal", "§b还真面板（完整属性）"],
    ["combat", "§c战斗面板（血蓝/护盾/伤害）"],
    ["status", "§e修仙状态（灵石/修道/功法）"],
    ["quest", "§d任务进度（已接受任务）"],
    ["none", "§7关闭常驻面板（显示血条/领悟）"],
  ]);
  const form = new ActionFormData().title("切换 HUD 面板").body(`当前面板：§f${profile.hudMode}`);
  for (const [, label] of modes) form.button(label);
  const res = await showForm(player, form);
  if (!res || res.canceled || res.selection === undefined) return;
  profile.hudMode = modes[res.selection][0];
  saveProfile(player, profile);
  player.sendMessage(`§a[面板] 已切换为：${modes[res.selection][1]}`);
}

/** @param {import("@minecraft/server").Player} player */
async function openCultivationSubmenu(player) {
  const profile = getProfile(player);
  const body = [
    `§7筑基奇物：${formatTreasureLabel(profile.treasure) || "§8无"}`,
    `§7当前功法：${formatTechniqueLabel(profile.technique) || "§8无"}`,
    `§7修道天数：§f${profile.days} 载`,
    `§7瘴气进度：§f${profile.miasma}/100`,
  ].join("\n");
  const form = new ActionFormData().title("修仙档案与功法管理").body(body)
    .button("§c散去当前功法")
    .button("§7返回");
  const res = await showForm(player, form);
  if (!res || res.canceled || res.selection !== 0) return;
  const confirm = await showForm(player, new MessageFormData()
    .title("确认散功")
    .body("确定要散去当前修习的功法吗？此操作不可撤销。")
    .button1("确认散功")
    .button2("取消"));
  if (confirm?.selection === 0) abandonTechnique(player);
}

/** @param {import("@minecraft/server").Player} player */
async function openShopSubmenu(player) {
  const profile = getProfile(player);
  const form = new ActionFormData()
    .title("坊市商店与回收")
    .body(`§b灵石: §f${profile.spiritStone}   §e耀金: §f${profile.gold}`);
  for (const item of SHOP_BUY_ITEMS) {
    form.button(`§a购买 ${item.name}（${item.price} 灵石）`);
  }
  form.button("§e一键出售背包可回收物").button("§7关闭");
  const res = await showForm(player, form);
  if (!res || res.canceled || res.selection === undefined) return;
  if (res.selection < SHOP_BUY_ITEMS.length) {
    buyShopItem(player, SHOP_BUY_ITEMS[res.selection].id);
  } else if (res.selection === SHOP_BUY_ITEMS.length) {
    sellAllShopItems(player);
  }
}

/** @param {import("@minecraft/server").Player} player */
async function confirmSuicide(player) {
  const res = await showForm(player, new MessageFormData()
    .title("确认自刎归天")
    .body("确定要立即身死道消并触发复活吗？")
    .button1("确认")
    .button2("取消"));
  if (res?.selection === 0) {
    const profile = getProfile(player);
    profile.hp = 0;
    saveProfile(player, profile);
    defeatPlayer(player, "选择自刎归天");
  }
}

/** 初始化统一菜单入口：命令 `/gold:menu` + 右键菜单雪球 */
export function initUnifiedMenu() {
  system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
    customCommandRegistry.registerCommand({
      name: "gold:menu",
      description: "打开玄黄纪元统一主菜单",
      permissionLevel: CommandPermissionLevel.Any,
      cheatsRequired: false,
    }, (origin) => runPlayerCommand(origin, "主菜单", false, openUnifiedMenu));
  });

  world.beforeEvents.itemUse.subscribe((event) => {
    const item = event.itemStack;
    if (!isUnifiedMenuItem(item)) return;
    event.cancel = true;
    const player = event.source;
    runFormSession(player, "主菜单", () => openUnifiedMenu(player));
  });
}
