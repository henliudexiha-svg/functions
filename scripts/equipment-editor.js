import {
  CommandPermissionLevel, CustomCommandSource, CustomCommandStatus,
  ItemTypes, PlayerPermissionLevel, system,
} from "@minecraft/server";
import { ModalFormData } from "@minecraft/server-ui";
import { DISPLAY_SLOT, equippedWeapon } from "./equipment.js";
import { equipmentScoreFields, readEquipmentScoreValues, saveEquipmentScoreValues } from "./equipment-stats.js";
import { showForm } from "./forms.js";
import { getArmor, getWeapon, saveArmorRegistration, saveWeaponRegistration } from "./weapons.js";

/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").CustomCommandOrigin} CommandOrigin */
/** @typedef {import("./weapons.js").WeaponDefinition} WeaponDefinition */

const editingPlayers = new Set();
const MODES = /** @type {const} */ ([
  ["近战", "melee"],
  ["远程投射", "projectile"],
  ["灵力枪", "spirit"],
  ["燧发枪", "flintlock"],
  ["灵力弯刀", "sabre"],
]);

/** @param {boolean | number | string | undefined} value */
function fieldText(value) {
  return typeof value === "string" ? value.trim() : "";
}

/** @param {string} text @param {string} name */
function readInteger(text, name) {
  const value = Number(text);
  if (!/^-?\d+$/.test(text) || value < -2147483648 || value > 2147483647) {
    throw new Error(`${name}需要使用计分板整数。`);
  }
  return value;
}

/** @param {Player} player @param {boolean} armor @param {string} item
 * @returns {Promise<WeaponDefinition | undefined>}
 */
async function newDefinition(player, armor, item) {
  const form = new ModalFormData().title(armor ? "登记新防具" : "登记新武器")
    .textField("名称", "展示及提示用名称", { defaultValue: item })
    .textField("类型编号", "填一个未被占用的正整数，如 1001");
  if (!armor) {
    form.dropdown("攻击方式", MODES.map(([label]) => label))
      .textField("展示品 ID", "留空使用该攻击方式的默认展示品")
      .textField("攻击冷却（游戏刻）", "留空使用默认值")
      .textField("投射物实体 ID", "远程投射必填，如 minecraft:arrow")
      .textField("旧版物品 data", "需要匹配旧版 data 时填写");
  }
  const values = (await showForm(player, form.submitButton("下一步")))?.formValues;
  if (!values) return undefined;

  const name = fieldText(values[0]);
  const type = readInteger(fieldText(values[1]), "类型编号");
  if (!name) throw new Error("请输入名称。");
  if (type < 1) throw new Error("类型编号需要是正整数。");
  if (armor) return { item, name, type };

  const mode = MODES[Number(values[2])]?.[1];
  if (!mode) throw new Error("请选择攻击方式。");
  const display = fieldText(values[3]) || undefined;
  const cooldown = fieldText(values[4]);
  const projectile = fieldText(values[5]);
  const data = fieldText(values[6]);
  if (mode === "projectile" && !projectile) throw new Error("请输入远程武器会发出的投射物实体 ID。");
  if (mode !== "projectile" && projectile) throw new Error("投射物实体 ID 用于远程投射方式。");
  return {
    item, name, type, display,
    cooldown: cooldown ? readInteger(cooldown, "攻击冷却") : undefined,
    data: data ? readInteger(data, "旧版物品 data") : undefined,
    projectile: projectile || undefined,
    skill: mode === "melee" || mode === "projectile" ? undefined : mode,
  };
}

/** @param {Player} player @param {boolean} armor */
async function editEquipment(player, armor) {
  const getEquipment = armor ? getArmor : getWeapon;
  const initialItem = !armor && player.selectedSlotIndex === DISPLAY_SLOT
    ? equippedWeapon(player).item
    : player.getComponent("minecraft:inventory")?.container?.getItem(player.selectedSlotIndex);
  const result = await showForm(player, new ModalFormData().title(armor ? "防具编辑器" : "武器编辑器")
    .textField("已加载的物品 ID", armor ? "填写可穿戴物品的 ID" : "如 minecraft:stick", { defaultValue: initialItem?.typeId ?? "" })
    .submitButton("下一步"));
  if (!result?.formValues) return;
  const input = fieldText(result.formValues[0]);
  const item = input && ItemTypes.get(input)?.id;
  if (!item) throw new Error("请输入世界里已加载的物品 ID。");

  const existing = getEquipment(item);
  const definition = existing ? undefined : await newDefinition(player, armor, item);
  if (!existing && !definition) return;
  const key = existing?.scoreKey ?? `${armor ? "fj" : "wq"}${definition.type}`;
  const name = existing?.name ?? definition.name;
  const original = readEquipmentScoreValues(key);
  const form = new ModalFormData().title(`${name}（${key}）`);
  for (const [index, { name, id }] of equipmentScoreFields.entries()) {
    form.textField(`${name}（${id}）`, "填整数。留空保留，填 0 清零", { defaultValue: original[index]?.toString() ?? "" });
  }
  const submitted = (await showForm(player, form.submitButton("保存")))?.formValues;
  if (!player.isValid || !submitted) return;
  if (player.playerPermissionLevel !== PlayerPermissionLevel.Operator) throw new Error("只有管理员可以保存装备。");
  if (getEquipment(item) !== existing) throw new Error("此物品的注册配置已变更，请重新打开编辑器。");

  const values = equipmentScoreFields.map(({ name }, index) => {
    const text = fieldText(submitted[index]);
    return text ? readInteger(text, name) : undefined;
  });
  saveEquipmentScoreValues(key, original, values, () => {
    if (definition) {
      if (armor) saveArmorRegistration(definition);
      else saveWeaponRegistration(definition);
    }
  });
  player.sendMessage(`§a[装备] 已保存 ${name}（${key}）。`);
}

/** @param {CommandOrigin} origin @param {boolean} armor */
function openEquipmentEditor(origin, armor) {
  const entity = origin.sourceEntity;
  if (origin.sourceType !== CustomCommandSource.Entity || entity?.typeId !== "minecraft:player") {
    return { status: CustomCommandStatus.Failure, message: "请在游戏内从聊天栏打开装备编辑器。" };
  }
  const player = /** @type {Player} */ (entity);
  if (player.playerPermissionLevel !== PlayerPermissionLevel.Operator) {
    return { status: CustomCommandStatus.Failure, message: "只有管理员可以编辑装备。" };
  }
  const playerId = player.id;
  if (editingPlayers.has(playerId)) {
    return { status: CustomCommandStatus.Failure, message: "装备编辑器已打开。" };
  }
  editingPlayers.add(playerId);
  system.run(async () => {
    try {
      if (player.isValid) await editEquipment(player, armor);
    } catch (error) {
      if (player.isValid) player.sendMessage(`§c[装备] ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      editingPlayers.delete(playerId);
    }
  });
  return { status: CustomCommandStatus.Success };
}

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
  customCommandRegistry.registerCommand({
    name: "gold:bugwq", description: "打开武器编辑器",
    permissionLevel: CommandPermissionLevel.Admin, cheatsRequired: false,
  }, origin => openEquipmentEditor(origin, false));
  customCommandRegistry.registerCommand({
    name: "gold:bugfj", description: "打开防具编辑器",
    permissionLevel: CommandPermissionLevel.Admin, cheatsRequired: false,
  }, origin => openEquipmentEditor(origin, true));
});
