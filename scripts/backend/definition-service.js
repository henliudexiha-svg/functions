import { PlayerPermissionLevel } from "@minecraft/server";
import { eventBus } from "../core/event-bus.js";
import {
  armorRegistry, deleteArmorSpec, deleteWeaponSpec, DISPLAY_SLOT, equippedWeapon,
  saveArmorSpec, saveWeaponSpec, weaponRegistry,
} from "./equipment-service.js";
import { MAX_DROP_AMOUNT } from "./item-drops.js";
import { deleteMobSpec, mobRegistry, saveMobSpec } from "./mob-service.js";
import {
  deleteTechniqueSpec, getDefaultTechniqueByItem, getTechniqueByItem, listTechniqueBooks, saveTechniqueSpec,
} from "./technique-service.js";

const domains = {
  weapon: { registry: weaponRegistry, save: saveWeaponSpec, remove: deleteWeaponSpec },
  armor: { registry: armorRegistry, save: saveArmorSpec, remove: deleteArmorSpec },
  mob: { registry: mobRegistry, save: saveMobSpec, remove: deleteMobSpec },
};

export function initDefinitionService() {
  eventBus.on("definitions:request", ({ player, category, action, key, value, expected, respond }) => {
    let result;
    try {
      if (player.playerPermissionLevel !== PlayerPermissionLevel.Operator) throw new Error("只有 OP 可以管理玩法定义。");
      const technique = category === "technique";
      const domain = domains[/** @type {keyof typeof domains} */ (category)];
      const current = technique ? getTechniqueByItem(key) : domain.registry.get(key);
      switch (action) {
        case "list":
          result = technique ? listTechniqueBooks() : domain.registry.entries();
          break;
        case "get": {
          const fallback = technique ? getDefaultTechniqueByItem(key) : domain.registry.getBuiltIn(key);
          result = category === "mob" ? { current, maxDropAmount: MAX_DROP_AMOUNT } : { current, fallback };
          break;
        }
        case "held":
          result = category === "weapon" && player.selectedSlotIndex === DISPLAY_SLOT
            ? equippedWeapon(player).item?.typeId
            : player.getComponent("minecraft:inventory")?.container?.getItem(player.selectedSlotIndex)?.typeId;
          break;
        case "save":
        case "delete":
          if (current !== expected) throw new Error("这条定义已经更新，请重新打开后编辑。");
          if (action === "delete") {
            if (technique) deleteTechniqueSpec(key);
            else domain.remove(key);
          } else if (technique) {
            result = saveTechniqueSpec(key, value);
          } else {
            result = domain.save(category === "mob" ? { ...value, name: key } : { ...value, item: key });
          }
          break;
        default:
          throw new Error("未知的定义操作。");
      }
    } catch (error) {
      respond({ error });
      return;
    }
    respond({ result });
  });
}
