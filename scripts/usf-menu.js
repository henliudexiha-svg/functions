// Adapted from the USF V2 menu and policy editor by EarthDLL.
import {
  CommandPermissionLevel, CustomCommandSource, CustomCommandStatus,
  EquipmentSlot, PlayerPermissionLevel, system, world,
} from "@minecraft/server";
import { ActionFormData, FormCancelationReason, ModalFormData } from "@minecraft/server-ui";
import { score } from "./scoreboard.js";

/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {{
 *   title: string, type: number, group: string, index: number, operation: number,
 *   tag: string, custom_icon: string, command: string, page_title: string, page: string,
 * }} MenuButton */
/** @typedef {{
 *   title: string, body: string, groups: Record<string, string>, things: MenuButton[],
 *   operation: number, in: string, out: string,
 * }} Policy */
/** @typedef {{ read: () => string | number | boolean | import("@minecraft/server").Vector3 | undefined,
 *   write: (value: string) => void }} PolicyStorage */

const POLICY_ITEM = "gold:config_file";
const ITEM_DATA = "gold:usf_data";
const MAIN_MENU = "gold:usf_menu";
const HURT_STYLE = "gold:usf_hurt";
const openMenus = new Set();

/** @param {Player} player @param {string} text */
function renderText(player, text) {
  const { x, y, z } = player.location;
  const values = {
    name: player.name,
    pos: [x, y, z].map(Math.floor).join(" "),
    dimension: player.dimension.id,
    health: String(score(player, "hp")),
    level: String(player.level),
    count: String(world.getAllPlayers().length),
  };
  return text.replaceAll("\\n", "\n").replace(/\/board\.([^\s/]+?)\.score|\/(name|pos|dimension|health|level|count)(?![\w.])/g,
    (_, objective, key) => objective ? String(score(player, objective)) : values[key]);
}

/** @param {PolicyStorage} storage @param {boolean} [main] @returns {Policy} */
function readPolicy(storage, main = false) {
  const raw = storage.read();
  return {
    title: main ? "主菜单" : "",
    body: main ? "欢迎来到主菜单！" : "",
    groups: {},
    things: [],
    operation: 0,
    in: "",
    out: "",
    ...(typeof raw === "string" ? JSON.parse(raw) : {}),
  };
}

/** @param {Player} player @param {() => Promise<void> | void} action */
function schedule(player, action) {
  if (openMenus.has(player.id)) return;
  const playerId = player.id;
  openMenus.add(playerId);
  system.run(async () => {
    try {
      if (player.isValid) await action();
    } catch (error) {
      if (player.isValid) player.sendMessage(`§c[菜单] ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      openMenus.delete(playerId);
    }
  });
}

/** @template {import("@minecraft/server-ui").FormResponse} Response
 * @param {Player} player @param {{show: (player: Player) => Promise<Response>}} form
 */
async function show(player, form) {
  for (let attempt = 0; player.isValid; attempt++) {
    const result = await form.show(player);
    if (result.cancelationReason !== FormCancelationReason.UserBusy) return result;
    if (attempt === 9) throw new Error("请关闭聊天栏或其他界面后重试。");
    await system.waitTicks(5);
  }
  return undefined;
}

/** @param {string} text @returns {string[]} */
function commandList(text) {
  if (!text.trim()) return [];
  const commands = JSON.parse(text);
  if (!Array.isArray(commands) || commands.some(command => typeof command !== "string" || !command.trim())) {
    throw new Error('命令格式应为 ["命令1","命令2"]。');
  }
  return commands;
}

/** @param {Player} player @param {string} commands */
function runCommands(player, commands) {
  for (const command of commandList(commands)) {
    try {
      player.runCommand(command.trim().replace(/^\//, ""));
    } catch (error) {
      console.warn(`[Gold 菜单] ${command}: ${error}`);
    }
  }
}

/** @param {Player} player @param {Policy} policy @param {boolean} [preview] */
async function showPolicy(player, policy, preview = false) {
  let group = "";
  if (!preview) runCommands(player, policy.in);
  while (player.isValid) {
    const form = new ActionFormData().title(policy.title || "菜单").body(renderText(player, policy.body));
    const groups = group ? [] : Object.keys(policy.groups);
    for (const name of groups) form.button(name, policy.groups[name] || undefined);
    const buttons = policy.things
      .filter(button => button.group === group && (!button.tag || player.hasTag(button.tag)))
      .sort((left, right) => right.index - left.index);
    for (const button of buttons) form.button(button.title, button.custom_icon || undefined);
    const back = group && policy.operation === 0;
    form.button(back ? "返回菜单" : "关闭");
    const result = await show(player, form);
    if (!result || result.canceled || result.selection === groups.length + buttons.length) {
      if (back) {
        group = "";
        continue;
      }
      if (!group && !preview) runCommands(player, policy.out);
      return;
    }
    const selection = result.selection;
    if (selection === undefined) return;
    if (selection < groups.length) {
      group = groups[selection];
      continue;
    }
    const button = buttons[selection - groups.length];
    if (!button) return;
    if (button.type === 4) {
      await show(player, new ActionFormData().title(button.page_title || "确认页面")
        .body(renderText(player, button.page)).button("关闭"));
    } else if (button.type === 0 && !preview) {
      runCommands(player, button.command);
    }
    if (button.operation !== 0) return;
  }
}

/** @param {Player} player @param {Policy} policy */
async function editHeading(player, policy) {
  const result = await show(player, new ModalFormData().title("策略文件的配置设置")
    .textField("标题", "输入标题", { defaultValue: policy.title })
    .textField("正文", "可使用 /name 和 /board.hp.score", { defaultValue: policy.body })
    .dropdown("关闭二级菜单后的操作", ["返回菜单", "关闭页面"], { defaultValueIndex: policy.operation })
    .textField("打开时执行的命令", '["命令"]', { defaultValue: policy.in })
    .textField("直接关闭时执行的命令", '["命令"]', { defaultValue: policy.out }));
  if (!result?.formValues) return false;
  const [title, body, operation, enter, exit] = result.formValues;
  commandList(String(enter));
  commandList(String(exit));
  Object.assign(policy, { title, body, operation, in: enter, out: exit });
  return true;
}

/** @param {Player} player @param {Policy} policy @param {MenuButton | undefined} button */
async function editButton(player, policy, button) {
  const groups = ["", ...Object.keys(policy.groups)];
  const result = await show(player, new ModalFormData().title("设置按钮配置")
    .textField("按钮标题", "输入标题", { defaultValue: button?.title ?? "" })
    .dropdown("所属二级菜单", ["主菜单", ...groups.slice(1)], { defaultValueIndex: Math.max(0, groups.indexOf(button?.group ?? "")) })
    .slider("显示优先级", 0, 100, { valueStep: 1, defaultValue: button?.index ?? 0 })
    .textField("所需玩家标签（可留空）", "输入标签", { defaultValue: button?.tag ?? "" })
    .textField("图标路径（可留空）", "textures/items/paper", { defaultValue: button?.custom_icon ?? "" })
    .dropdown("按钮操作", ["执行命令", "确认页面"], { defaultValueIndex: button?.type === 4 ? 1 : 0 })
    .textField("命令列表", '["命令"]', { defaultValue: button?.command ?? "" })
    .textField("确认页标题", "输入标题", { defaultValue: button?.page_title ?? "" })
    .textField("确认页内容", "输入内容", { defaultValue: button?.page ?? "" })
    .dropdown("执行后的操作", ["返回菜单", "关闭页面"], { defaultValueIndex: button?.operation ?? 0 }));
  if (!result?.formValues) return false;
  const [title, group, index, tag, icon, type, command, pageTitle, page, operation] = result.formValues;
  if (!String(title).trim()) throw new Error("按钮标题不能为空。");
  if (type === 0) commandList(String(command));
  const config = {
    title: String(title), group: groups[Number(group)], index: Number(index), tag: String(tag),
    custom_icon: String(icon), type: type === 0 ? 0 : 4, operation: Number(operation),
    command: String(command), page_title: String(pageTitle), page: String(page),
  };
  if (button) Object.assign(button, config);
  else policy.things.push(config);
  return true;
}

/** @param {Player} player @param {Policy} policy */
async function editGroups(player, policy) {
  const groups = Object.keys(policy.groups);
  const form = new ModalFormData().title("编辑二级菜单")
    .textField("新增菜单名称", "留空则不新增")
    .textField("新增菜单图标路径", "textures/items/paper");
  for (const name of groups) form.toggle(`删除 ${name}`);
  const result = await show(player, form);
  if (!result?.formValues) return false;
  const [name, icon, ...remove] = result.formValues;
  const removed = groups.filter((_, index) => remove[index] === true);
  for (const group of removed) delete policy.groups[group];
  policy.things = policy.things.filter(button => !removed.includes(button.group));
  const group = String(name).trim();
  if (group) {
    Object.defineProperty(policy.groups, group, { value: String(icon), enumerable: true, configurable: true });
  }
  return Boolean(group || removed.length);
}

/** @param {Player} player @param {PolicyStorage} storage @param {boolean} [main] */
async function editPolicy(player, storage, main = false) {
  let previous = storage.read();
  const policy = readPolicy(storage, main);
  while (player.isValid && player.playerPermissionLevel === PlayerPermissionLevel.Operator) {
    const form = new ActionFormData().title(main ? "编辑主菜单" : "编辑策略文件")
      .button("修改配置").button("二级菜单").button("添加按钮").button("预览").button("删除按钮");
    for (const button of policy.things) form.button(button.title);
    const result = await show(player, form);
    if (result?.canceled !== false || result.selection === undefined) return;
    const index = result.selection;
    let changed = false;
    if (index === 0) changed = await editHeading(player, policy);
    else if (index === 1) changed = await editGroups(player, policy);
    else if (index === 2) changed = await editButton(player, policy, undefined);
    else if (index === 3) await showPolicy(player, policy, true);
    else if (index === 4 && policy.things.length) {
      const remove = new ModalFormData().title("删除按钮");
      for (const button of policy.things) remove.toggle(button.title);
      const selection = await show(player, remove);
      const flags = selection?.formValues;
      if (flags?.some(value => value === true)) {
        policy.things = policy.things.filter((_, position) => flags[position] !== true);
        changed = true;
      }
    } else if (index >= 5 && policy.things[index - 5]) {
      changed = await editButton(player, policy, policy.things[index - 5]);
    }
    if (changed && player.isValid && player.playerPermissionLevel === PlayerPermissionLevel.Operator) {
      if (storage.read() !== previous) throw new Error("策略已被改动，请重新打开编辑器。");
      const data = JSON.stringify(policy);
      storage.write(data);
      previous = data;
    }
  }
}

/** @param {Player} player */
function heldPolicySlot(player) {
  const mainhand = player.getComponent("minecraft:inventory")?.container?.getSlot(player.selectedSlotIndex);
  if (mainhand?.getItem()?.typeId === POLICY_ITEM) return mainhand;
  const offhand = player.getComponent("minecraft:equippable")?.getEquipmentSlot(EquipmentSlot.Offhand);
  if (offhand?.getItem()?.typeId === POLICY_ITEM) return offhand;
  return undefined;
}

/** @param {import("@minecraft/server").ContainerSlot | undefined} slot @returns {PolicyStorage} */
function heldPolicy(slot) {
  if (!slot) throw new Error("请手持策略文件（gold:config_file）。");
  const checkSlot = () => {
    if (slot.getItem()?.typeId !== POLICY_ITEM) throw new Error("请把策略文件留在打开菜单时所在的物品栏。");
  };
  return {
    read: () => {
      checkSlot();
      return slot.getDynamicProperty(ITEM_DATA);
    },
    write: value => {
      checkSlot();
      slot.setDynamicProperty(ITEM_DATA, value);
    },
  };
}

const mainStorage = {
  read: () => world.getDynamicProperty(MAIN_MENU),
  write: value => world.setDynamicProperty(MAIN_MENU, value),
};

/** @param {Player} player @param {string} key @param {PolicyStorage} storage */
async function bindBlock(player, key, storage) {
  const raw = storage.read();
  const previous = world.getDynamicProperty(key);
  const result = await show(player, new ActionFormData().title("绑定策略文件")
    .body(previous === undefined ? "该方块未绑定策略文件。" : "该方块已绑定策略文件。")
    .button("绑定当前策略文件").button("解绑").button("取消"));
  if (result?.canceled !== false || player.playerPermissionLevel !== PlayerPermissionLevel.Operator) return;
  if (world.getDynamicProperty(key) !== previous) throw new Error("方块绑定已被更改，请重试。");
  if (result.selection === 0) {
    if (typeof raw !== "string") throw new Error("请先编辑并保存策略文件。");
    world.setDynamicProperty(key, raw);
  } else if (result.selection === 1) {
    world.setDynamicProperty(key, undefined);
  } else {
    return;
  }
  player.sendMessage("§a[菜单] 方块绑定已更新。");
}

world.beforeEvents.playerInteractWithBlock.subscribe(event => {
  if (event.cancel) return;
  const { player, block } = event;
  const { x, y, z } = block.location;
  const key = `gold:usf_block:${block.dimension.id}:${x}:${y}:${z}`;
  const slot = player.playerPermissionLevel === PlayerPermissionLevel.Operator ? heldPolicySlot(player) : undefined;
  if (slot) {
    event.cancel = true;
    if (!event.isFirstEvent) return;
    if (player.isSneaking) schedule(player, () => bindBlock(player, key, heldPolicy(slot)));
    else schedule(player, () => editPolicy(player, heldPolicy(slot)));
    return;
  }
  const raw = world.getDynamicProperty(key);
  if (typeof raw !== "string") return;
  event.cancel = true;
  if (event.isFirstEvent) schedule(player, () => showPolicy(player, JSON.parse(raw)));
});

world.beforeEvents.playerInteractWithEntity.subscribe(event => {
  if (event.cancel) return;
  const { player, target } = event;
  if (target.typeId !== "minecraft:npc") return;
  const item = player.playerPermissionLevel === PlayerPermissionLevel.Operator
    ? player.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand) : undefined;
  if (item?.typeId === POLICY_ITEM) {
    event.cancel = true;
    const raw = item.getDynamicProperty(ITEM_DATA);
    const remove = player.isSneaking;
    schedule(player, () => {
      if (player.playerPermissionLevel !== PlayerPermissionLevel.Operator || !target.isValid) return;
      if (!remove && typeof raw !== "string") throw new Error("请先编辑并保存策略文件。");
      target.setDynamicProperty(ITEM_DATA, remove ? undefined : raw);
      player.sendMessage(remove ? "§a[菜单] 已解除 NPC 的绑定。" : "§a[菜单] 已绑定到 NPC。");
    });
    return;
  }
  const raw = target.getDynamicProperty(ITEM_DATA);
  if (typeof raw !== "string") return;
  event.cancel = true;
  schedule(player, () => showPolicy(player, JSON.parse(raw)));
});

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
  customCommandRegistry.registerCommand({
    name: "gold:menu", description: "打开自定义主菜单",
    permissionLevel: CommandPermissionLevel.Any, cheatsRequired: false,
  }, origin => openCommand(origin, player => showPolicy(player, readPolicy(mainStorage, true))));
  customCommandRegistry.registerCommand({
    name: "gold:menuedit", description: "编辑自定义主菜单",
    permissionLevel: CommandPermissionLevel.Admin, cheatsRequired: false,
  }, origin => openCommand(origin, player => editPolicy(player, mainStorage, true)));
  customCommandRegistry.registerCommand({
    name: "gold:policyedit", description: "编辑手中的策略文件",
    permissionLevel: CommandPermissionLevel.Admin, cheatsRequired: false,
  }, origin => openCommand(origin, player => editPolicy(player, heldPolicy(heldPolicySlot(player)))));
  customCommandRegistry.registerCommand({
    name: "gold:menublood", description: "设置 USF 式打怪血条",
    permissionLevel: CommandPermissionLevel.Admin, cheatsRequired: false,
  }, origin => openCommand(origin, async player => {
    if (player.playerPermissionLevel !== PlayerPermissionLevel.Operator) return;
    const result = await show(player, new ModalFormData().title("伤害血量显示")
      .dropdown("全服显示方式", ["关闭", "条状", "心形"], { defaultValueIndex: Number(world.getDynamicProperty(HURT_STYLE) ?? 0) }));
    if (player.isValid && player.playerPermissionLevel === PlayerPermissionLevel.Operator && result?.formValues) {
      world.setDynamicProperty(HURT_STYLE, Number(result.formValues[0]));
    }
  }));
});

/** @param {import("@minecraft/server").CustomCommandOrigin} origin
 * @param {(player: Player) => Promise<void>} action */
function openCommand(origin, action) {
  const entity = origin.sourceEntity;
  if (origin.sourceType !== CustomCommandSource.Entity || entity?.typeId !== "minecraft:player") {
    return { status: CustomCommandStatus.Failure, message: "请在游戏内从玩家聊天栏执行。" };
  }
  const player = /** @type {Player} */ (entity);
  schedule(player, () => action(player));
  return { status: CustomCommandStatus.Success };
}

/** @param {Player} player @param {number} current @param {number} maximum */
export function showUsfHurt(player, current, maximum) {
  const style = world.getDynamicProperty(HURT_STYLE);
  if ((style !== 1 && style !== 2) || maximum <= 0 || score(player, "xqcd") || score(player, "cd") || player.hasTag("gf")) return;
  const filled = Math.min(20, Math.ceil(current / maximum * 20));
  const hearts = Math.ceil(current / 2);
  const text = style === 1 ? `§a${"||".repeat(filled)}§f${"||".repeat(20 - filled)}`
    : current <= 20 ? "".repeat(hearts) : ` × ${hearts}`;
  player.onScreenDisplay.setActionBar(`${text}  ${current}/${maximum}`);
}
