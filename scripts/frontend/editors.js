import {
  CustomCommandParamType, EquipmentSlot, ItemTypes, PlayerPermissionLevel, system, world,
} from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { getArmor, getWeapon, saveArmorSpec, saveWeaponSpec, DISPLAY_SLOT, equippedWeapon } from "../backend/equipment-service.js";
import { formatProgressView, getProfile, restoreProgressSnapshot, saveProfile, saveProgressSnapshot } from "../backend/player-state.js";
import { getTechniqueByItem, saveTechniqueSpec } from "../backend/technique-service.js";
import { ATTRIBUTE_SCHEMAS, EQUIPMENT_ATTRIBUTES } from "../data/attributes.js";
import { SKILL_TEMPLATES } from "../data/equipment.js";
import { CommandPermissionLevel, runPlayerCommand, runTargetCommand } from "./command-router.js";
import { runFormSession, showForm, showSchemaModal } from "./form-engine.js";
import { HURT_STYLE_KEY } from "./hud-manager.js";
import { MAIN_POLICY_KEY, showPolicyMenu } from "./unified-menu.js";

/**
 * 统一管理员编辑器与管理命令（基于 Schema 模板生成表单）。
 * 整合原 equipment-editor.js、usf-menu.js 编辑器部分、commands.js。
 */

const POLICY_ITEM = "gold:config_file";
const ITEM_DATA = "gold:usf_data";
const ACTION_ENUM = "gold:bugshuju_action";
const SEE_MODE_ENUM = "gold:bugsee_mode";
const PLAYER_PARAM = { name: "player", type: CustomCommandParamType.PlayerSelector };

const WEAPON_MODES = /** @type {const} */ ([
  ["近战", "melee"],
  ["远程投射", "projectile"],
  ...Object.keys(SKILL_TEMPLATES).map((id) => [`技能: ${id}`, id]),
]);

/** 模板化武器/防具编辑器（直接读写 DynamicProperty 唯一真值） */
/** @param {import("@minecraft/server").Player} player @param {boolean} isArmor */
async function openEquipmentEditor(player, isArmor) {
  const initial = !isArmor && player.selectedSlotIndex === DISPLAY_SLOT
    ? equippedWeapon(player).item
    : player.getComponent("minecraft:inventory")?.container?.getItem(player.selectedSlotIndex);

  const pick = await showSchemaModal(player, isArmor ? "防具编辑器" : "武器编辑器", [
    { key: "item", type: "text", label: "已加载的物品 ID", placeholder: "如 minecraft:stick", defaultValue: initial?.typeId ?? "", required: true },
  ], "下一步");
  if (!pick) return;

  const itemId = ItemTypes.get(pick.item)?.id;
  if (!itemId) throw new Error("请输入世界里已加载的物品 ID。");

  const existing = isArmor ? getArmor(itemId) : getWeapon(itemId);
  let baseDef = existing ? { ...existing } : undefined;

  if (!baseDef) {
    /** @type {import("./form-engine.js").FormFieldSchema[]} */
    const defFields = [
      { key: "name", type: "text", label: "名称", defaultValue: itemId, required: true },
      { key: "type", type: "int", label: "类型编号", placeholder: "如 1001", min: 1, required: true },
    ];
    if (!isArmor) {
      defFields.push(
        { key: "modeIdx", type: "dropdown", label: "攻击方式", options: WEAPON_MODES.map(([label]) => label), defaultValue: 0 },
        { key: "display", type: "text", label: "展示品 ID（留空默认）" },
        { key: "cooldown", type: "int", label: "攻击冷却（tick，留空默认）", min: 0 },
        { key: "projectile", type: "text", label: "投射物实体 ID（远程投射必填）" },
      );
    }
    const created = await showSchemaModal(player, isArmor ? "登记新防具" : "登记新武器", defFields, "下一步");
    if (!created) return;
    if (isArmor) {
      baseDef = { item: itemId, name: created.name, type: created.type, stats: {} };
    } else {
      const mode = WEAPON_MODES[created.modeIdx]?.[1];
      baseDef = {
        item: itemId,
        name: created.name,
        type: created.type,
        display: created.display || undefined,
        cooldown: created.cooldown,
        projectile: mode === "projectile" ? created.projectile : undefined,
        skill: mode !== "melee" && mode !== "projectile" ? mode : undefined,
        stats: {},
      };
    }
  }

  // 由 ATTRIBUTE_SCHEMAS 自动生成属性编辑字段
  const statFields = EQUIPMENT_ATTRIBUTES.map((attr) => ({
    key: attr.id,
    type: /** @type {"int"} */ ("int"),
    label: `${attr.label}（${attr.legacyKey}）`,
    placeholder: "留空保持，填 0 清零",
    defaultValue: baseDef.stats?.[attr.id] ?? "",
  }));

  const submitted = await showSchemaModal(player, `${baseDef.name} 属性配置`, statFields, "保存");
  if (!submitted) return;
  if (player.playerPermissionLevel !== PlayerPermissionLevel.Operator) throw new Error("只有管理员可以保存装备。");

  /** @type {Record<string, number>} */
  const nextStats = { ...(baseDef.stats ?? {}) };
  for (const attr of EQUIPMENT_ATTRIBUTES) {
    if (submitted[attr.id] !== undefined) nextStats[attr.id] = submitted[attr.id];
  }

  const finalSpec = { ...baseDef, stats: nextStats };
  const saved = isArmor ? saveArmorSpec(finalSpec) : saveWeaponSpec(finalSpec);
  player.sendMessage(`§a[装备] 已保存 ${saved.name}（${saved.item}）。`);
}

/** 模板化功法编辑器（/gold:buggf，与 bugwq/bugfj 交互风格一致） */
/** @param {import("@minecraft/server").Player} player */
async function openTechniqueEditor(player) {
  const held = player.getComponent("minecraft:inventory")?.container?.getItem(player.selectedSlotIndex);
  const pick = await showSchemaModal(player, "功法编辑器", [
    { key: "item", type: "text", label: "已加载的物品 ID", placeholder: "如 gf:lq_1 或 minecraft:book", defaultValue: held?.typeId ?? "", required: true },
  ], "下一步");
  if (!pick) return;

  const itemId = ItemTypes.get(pick.item)?.id;
  if (!itemId) throw new Error("请输入世界里已加载的物品 ID。");

  const existing = getTechniqueByItem(itemId);
  const meta = await showSchemaModal(player, existing ? `编辑功法：${existing.name}` : "登记新功法", [
    { key: "name", type: "text", label: "功法名称", placeholder: "如 九霄御雷诀", defaultValue: existing?.name ?? "", required: true },
    { key: "type", type: "int", label: "功法编号（正整数）", placeholder: "避开已有编号，如 201", defaultValue: existing?.type ?? "", min: 1, required: true },
    { key: "tier", type: "text", label: "品阶标签", placeholder: "如 §2练气 / §7筑基 / §e金丹", defaultValue: existing?.tier ?? "§2练气", required: true },
    { key: "minRealm", type: "int", label: "最低境界等级", placeholder: "1=练气 5=筑基 9=金丹", defaultValue: existing?.minRealm ?? 1, min: 1, required: true },
    { key: "duration", type: "int", label: "领悟所需时间（秒）", placeholder: "如 600", defaultValue: existing?.duration ?? 600, min: 1, required: true },
    { key: "manaCost", type: "int", label: "领悟每秒消耗灵力", placeholder: "如 3", defaultValue: existing?.manaCost ?? 3, min: 0, required: true },
  ], "下一步");
  if (!meta) return;

  const attrFields = ATTRIBUTE_SCHEMAS.map((attr) => ({
    key: attr.id,
    type: /** @type {"int"} */ ("int"),
    label: `${attr.label}（${attr.legacyKey}）`,
    placeholder: "留空保持，填 0 清零",
    defaultValue: existing?.attributes?.[attr.id] ?? "",
  }));
  const submitted = await showSchemaModal(player, `${meta.name} 属性加成`, attrFields, "保存");
  if (!submitted) return;
  if (player.playerPermissionLevel !== PlayerPermissionLevel.Operator) throw new Error("只有管理员可以保存功法。");

  /** @type {Record<string, number>} */
  const nextAttrs = { ...(existing?.attributes ?? {}) };
  for (const attr of ATTRIBUTE_SCHEMAS) {
    if (submitted[attr.id] !== undefined) nextAttrs[attr.id] = submitted[attr.id];
  }

  const saved = saveTechniqueSpec(itemId, {
    ...meta,
    attributes: nextAttrs,
    baseDivisors: existing?.baseDivisors ?? {},
    scaleWithOnline: existing?.scaleWithOnline ?? [],
    treasureBonus: existing?.treasureBonus,
  });
  player.sendMessage(`§a[功法] 已保存【${saved.name}】（编号 ${saved.type}，物品 ${itemId}）。`);
}

/** @param {string} text */
function parseCommandList(text) {
  if (!text.trim()) return [];
  const list = JSON.parse(text);
  if (!Array.isArray(list) || list.some((c) => typeof c !== "string" || !c.trim())) {
    throw new Error('命令格式应为 ["命令1","命令2"]。');
  }
  return list;
}

/** @param {{ read: () => any, write: (v: string) => void }} storage @param {boolean} [isMain] */
function readPolicy(storage, isMain = false) {
  const raw = storage.read();
  return {
    title: isMain ? "自定义扩展菜单" : "",
    body: isMain ? "欢迎使用玄黄扩展菜单！" : "",
    groups: {},
    things: [],
    operation: 0,
    in: "",
    out: "",
    ...(typeof raw === "string" ? JSON.parse(raw) : {}),
  };
}

/** USF 策略文件与扩展菜单编辑器 */
/** @param {import("@minecraft/server").Player} player @param {{ read: () => any, write: (v: string) => void }} storage @param {boolean} [isMain] */
async function openPolicyEditor(player, storage, isMain = false) {
  const policy = readPolicy(storage, isMain);
  while (player.isValid && player.playerPermissionLevel === PlayerPermissionLevel.Operator) {
    const form = new ActionFormData()
      .title(isMain ? "编辑扩展主菜单" : "编辑策略文件")
      .button("修改标题与事件命令")
      .button("编辑二级分组")
      .button("添加按钮")
      .button("预览菜单")
      .button("删除按钮");
    for (const btn of policy.things) form.button(`编辑：${btn.title}`);
    const res = await showForm(player, form);
    if (!res || res.canceled || res.selection === undefined) return;

    let changed = false;
    if (res.selection === 0) {
      const heading = await showSchemaModal(player, "菜单基础配置", [
        { key: "title", type: "text", label: "标题", defaultValue: policy.title },
        { key: "body", type: "text", label: "正文（支持 /name、{{name}}）", defaultValue: policy.body },
        { key: "operation", type: "dropdown", label: "关闭二级菜单后", options: ["返回菜单", "关闭页面"], defaultValue: policy.operation },
        { key: "in", type: "text", label: "打开时执行命令 JSON", defaultValue: policy.in },
        { key: "out", type: "text", label: "关闭时执行命令 JSON", defaultValue: policy.out },
      ], "保存");
      if (heading) {
        parseCommandList(heading.in);
        parseCommandList(heading.out);
        Object.assign(policy, heading);
        changed = true;
      }
    } else if (res.selection === 1) {
      const groups = Object.keys(policy.groups);
      const fields = [
        { key: "addName", type: /** @type {"text"} */ ("text"), label: "新增分组名称（留空不新增）" },
        { key: "addIcon", type: /** @type {"text"} */ ("text"), label: "新增分组图标路径", placeholder: "textures/items/paper" },
        ...groups.map((g, idx) => ({ key: `del_${idx}`, type: /** @type {"toggle"} */ ("toggle"), label: `删除分组 ${g}` })),
      ];
      const gRes = await showSchemaModal(player, "编辑二级分组", fields, "保存");
      if (gRes) {
        const removed = groups.filter((_, idx) => gRes[`del_${idx}`]);
        for (const r of removed) delete policy.groups[r];
        policy.things = policy.things.filter((/** @type {any} */ b) => !removed.includes(b.group));
        if (gRes.addName) policy.groups[gRes.addName] = gRes.addIcon ?? "";
        changed = Boolean(gRes.addName || removed.length);
      }
    } else if (res.selection === 2 || (res.selection >= 5 && policy.things[res.selection - 5])) {
      const target = res.selection === 2 ? undefined : policy.things[res.selection - 5];
      const groups = ["", ...Object.keys(policy.groups)];
      const bRes = await showSchemaModal(player, "设置按钮", [
        { key: "title", type: "text", label: "按钮标题", defaultValue: target?.title ?? "", required: true },
        { key: "groupIdx", type: "dropdown", label: "所属分组", options: ["主菜单", ...groups.slice(1)], defaultValue: Math.max(0, groups.indexOf(target?.group ?? "")) },
        { key: "index", type: "slider", label: "优先级", min: 0, max: 100, step: 1, defaultValue: target?.index ?? 0 },
        { key: "tag", type: "text", label: "所需标签（可留空）", defaultValue: target?.tag ?? "" },
        { key: "custom_icon", type: "text", label: "图标路径（可留空）", defaultValue: target?.custom_icon ?? "" },
        { key: "typeIdx", type: "dropdown", label: "操作类型", options: ["执行命令", "确认页面"], defaultValue: target?.type === 4 ? 1 : 0 },
        { key: "command", type: "text", label: "命令列表 JSON", defaultValue: target?.command ?? "" },
        { key: "page_title", type: "text", label: "确认页标题", defaultValue: target?.page_title ?? "" },
        { key: "page", type: "text", label: "确认页内容", defaultValue: target?.page ?? "" },
        { key: "operation", type: "dropdown", label: "执行后", options: ["返回菜单", "关闭页面"], defaultValue: target?.operation ?? 0 },
      ], "保存");
      if (bRes) {
        if (bRes.typeIdx === 0) parseCommandList(bRes.command);
        const cfg = {
          title: bRes.title, group: groups[bRes.groupIdx], index: bRes.index, tag: bRes.tag,
          custom_icon: bRes.custom_icon, type: bRes.typeIdx === 0 ? 0 : 4, operation: bRes.operation,
          command: bRes.command, page_title: bRes.page_title, page: bRes.page,
        };
        if (target) Object.assign(target, cfg);
        else policy.things.push(cfg);
        changed = true;
      }
    } else if (res.selection === 3) {
      await showPolicyMenu(player, policy, true);
    } else if (res.selection === 4 && policy.things.length) {
      const delRes = await showSchemaModal(
        player,
        "删除按钮",
        policy.things.map((/** @type {any} */ b, idx) => ({ key: `d_${idx}`, type: /** @type {"toggle"} */ ("toggle"), label: b.title })),
        "删除选中",
      );
      if (delRes) {
        policy.things = policy.things.filter((/** @type {any} */ _, idx) => !delRes[`d_${idx}`]);
        changed = true;
      }
    }

    if (changed) storage.write(JSON.stringify(policy));
  }
}

/** @param {import("@minecraft/server").Player} player */
function heldPolicySlot(player) {
  const main = player.getComponent("minecraft:inventory")?.container?.getSlot(player.selectedSlotIndex);
  if (main?.getItem()?.typeId === POLICY_ITEM) return main;
  const off = player.getComponent("minecraft:equippable")?.getEquipmentSlot(EquipmentSlot.Offhand);
  if (off?.getItem()?.typeId === POLICY_ITEM) return off;
  return undefined;
}

/** @param {import("@minecraft/server").ContainerSlot | undefined} slot */
function slotStorage(slot) {
  if (!slot) throw new Error("请手持策略文件（gold:config_file）。");
  const check = () => { if (slot.getItem()?.typeId !== POLICY_ITEM) throw new Error("策略文件已移出原栏位。"); };
  return {
    read: () => { check(); return slot.getDynamicProperty(ITEM_DATA); },
    write: (/** @type {string} */ value) => { check(); slot.setDynamicProperty(ITEM_DATA, value); },
  };
}

const mainPolicyStorage = {
  read: () => world.getDynamicProperty(MAIN_POLICY_KEY),
  write: (/** @type {string} */ value) => world.setDynamicProperty(MAIN_POLICY_KEY, value),
};

/** 补发护照并刷新面板 */
/** @param {import("@minecraft/server").Player} player */
function repairPlayer(player) {
  const profile = getProfile(player);
  try {
    if (profile.storyDone >= 1 && profile.storyDone <= 59) {
      player.runCommand('execute as @s[hasitem={item=gold:hz_1,quantity=0}] run give @s gold:hz_1 1 0 {"item_lock":{"mode":"lock_in_inventory"}}');
    } else if (profile.storyDone >= 60) {
      player.runCommand('execute as @s[hasitem={item=gold:hz_2,quantity=0}] run give @s gold:hz_2 1 0 {"item_lock":{"mode":"lock_in_inventory"}}');
    }
  } catch {
    // 忽略
  }
  profile.hudMode = "personal";
  saveProfile(player, profile);
  return `已为 ${player.name} 补发护照并校准状态。`;
}

/** 注册所有管理命令与策略文件交互 */
export function initEditorsAndCommands() {
  system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
    customCommandRegistry.registerEnum(ACTION_ENUM, ["save", "load"]);
    customCommandRegistry.registerEnum(SEE_MODE_ENUM, ["cur", "hold"]);

    customCommandRegistry.registerCommand({
      name: "gold:bugwq", description: "打开武器编辑器",
      permissionLevel: CommandPermissionLevel.Admin, cheatsRequired: false,
    }, (origin) => runPlayerCommand(origin, "装备", true, (p) => openEquipmentEditor(p, false)));

    customCommandRegistry.registerCommand({
      name: "gold:bugfj", description: "打开防具编辑器",
      permissionLevel: CommandPermissionLevel.Admin, cheatsRequired: false,
    }, (origin) => runPlayerCommand(origin, "装备", true, (p) => openEquipmentEditor(p, true)));

    customCommandRegistry.registerCommand({
      name: "gold:buggf", description: "打开功法编辑器",
      permissionLevel: CommandPermissionLevel.Admin, cheatsRequired: false,
    }, (origin) => runPlayerCommand(origin, "功法", true, openTechniqueEditor));

    customCommandRegistry.registerCommand({
      name: "gold:menuedit", description: "编辑扩展主菜单",
      permissionLevel: CommandPermissionLevel.Admin, cheatsRequired: false,
    }, (origin) => runPlayerCommand(origin, "菜单", true, (p) => openPolicyEditor(p, mainPolicyStorage, true)));

    customCommandRegistry.registerCommand({
      name: "gold:policyedit", description: "编辑手中的策略文件",
      permissionLevel: CommandPermissionLevel.Admin, cheatsRequired: false,
    }, (origin) => runPlayerCommand(origin, "菜单", true, (p) => openPolicyEditor(p, slotStorage(heldPolicySlot(p)))));

    customCommandRegistry.registerCommand({
      name: "gold:menublood", description: "设置打怪血条样式",
      permissionLevel: CommandPermissionLevel.Admin, cheatsRequired: false,
    }, (origin) => runPlayerCommand(origin, "菜单", true, async (p) => {
      const res = await showSchemaModal(p, "伤害血量显示", [
        { key: "style", type: "dropdown", label: "全服显示方式", options: ["关闭", "条状", "心形"], defaultValue: Number(world.getDynamicProperty(HURT_STYLE_KEY) ?? 0) },
      ], "保存");
      if (res) world.setDynamicProperty(HURT_STYLE_KEY, res.style);
    }));

    customCommandRegistry.registerCommand({
      name: "gold:bughf", description: "补发护照并校准玩家状态",
      permissionLevel: CommandPermissionLevel.Any, cheatsRequired: false,
      optionalParameters: [PLAYER_PARAM],
    }, (origin, targets) => runTargetCommand(origin, targets, repairPlayer));

    customCommandRegistry.registerCommand({
      name: "gold:bugshuju", description: "保存或恢复玩家进度快照",
      permissionLevel: CommandPermissionLevel.Any, cheatsRequired: false,
      mandatoryParameters: [{ name: ACTION_ENUM, type: CustomCommandParamType.Enum }],
      optionalParameters: [PLAYER_PARAM],
    }, (origin, action, targets) => runTargetCommand(origin, targets, action === "save" ? saveProgressSnapshot : restoreProgressSnapshot));

    customCommandRegistry.registerCommand({
      name: "gold:bugsee", description: "查看玩家当前档案或快照",
      permissionLevel: CommandPermissionLevel.Admin, cheatsRequired: false,
      optionalParameters: [PLAYER_PARAM, { name: SEE_MODE_ENUM, type: CustomCommandParamType.Enum }],
    }, (origin, targets, mode = "cur") => runTargetCommand(origin, targets, (p) => formatProgressView(p, mode), false));
  });

  // 方块与 NPC 绑定 USF 策略文件
  world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
    if (event.cancel) return;
    const { player, block } = event;
    const { x, y, z } = block.location;
    const key = `gold:usf_block:${block.dimension.id}:${x}:${y}:${z}`;
    const slot = player.playerPermissionLevel === PlayerPermissionLevel.Operator ? heldPolicySlot(player) : undefined;
    if (slot) {
      event.cancel = true;
      if (!event.isFirstEvent) return;
      if (player.isSneaking) {
        runFormSession(player, "菜单", async () => {
          const storage = slotStorage(slot);
          const raw = storage.read();
          const prev = world.getDynamicProperty(key);
          const res = await showForm(player, new ActionFormData().title("绑定策略文件")
            .body(prev === undefined ? "该方块未绑定策略文件。" : "该方块已绑定策略文件。")
            .button("绑定当前策略文件").button("解绑").button("取消"));
          if (!res || res.canceled) return;
          if (res.selection === 0) {
            if (typeof raw !== "string") throw new Error("请先编辑并保存策略文件。");
            world.setDynamicProperty(key, raw);
          } else if (res.selection === 1) {
            world.setDynamicProperty(key, undefined);
          } else return;
          player.sendMessage("§a[菜单] 方块绑定已更新。");
        });
      } else {
        runFormSession(player, "菜单", () => openPolicyEditor(player, slotStorage(slot)));
      }
      return;
    }
    const raw = world.getDynamicProperty(key);
    if (typeof raw !== "string") return;
    event.cancel = true;
    if (event.isFirstEvent) runFormSession(player, "菜单", () => showPolicyMenu(player, JSON.parse(raw)));
  });

  world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
    if (event.cancel) return;
    const { player, target } = event;
    if (target.typeId !== "minecraft:npc") return;
    const item = player.playerPermissionLevel === PlayerPermissionLevel.Operator
      ? player.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand) : undefined;
    if (item?.typeId === POLICY_ITEM) {
      event.cancel = true;
      const raw = item.getDynamicProperty(ITEM_DATA);
      const remove = player.isSneaking;
      runFormSession(player, "菜单", () => {
        if (!target.isValid) return;
        if (!remove && typeof raw !== "string") throw new Error("请先编辑并保存策略文件。");
        target.setDynamicProperty(ITEM_DATA, remove ? undefined : raw);
        player.sendMessage(remove ? "§a[菜单] 已解除 NPC 绑定。" : "§a[菜单] 已绑定到 NPC。");
      });
      return;
    }
    const raw = target.getDynamicProperty(ITEM_DATA);
    if (typeof raw !== "string") return;
    event.cancel = true;
    runFormSession(player, "菜单", () => showPolicyMenu(player, JSON.parse(raw)));
  });
}
