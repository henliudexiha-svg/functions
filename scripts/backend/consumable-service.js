import { ItemStack, ItemTypes, system, world } from "@minecraft/server";
import { registerConsumableQuality } from "./quality-definitions.js";
import { readQuality } from "./item-quality.js";
import { eventBus } from "../core/event-bus.js";
import { DataRegistry } from "../core/registry.js";
import { clampInt32 } from "../core/storage.js";
import { defeatPlayer } from "./combat-service.js";
import { BUILTIN_CONSUMABLES } from "../data/consumables.js";
import { applyBuff, grantCultivation, isInTrial, requestBreakthrough } from "./cultivation-service.js";
import { getComputedStats, getProfile, saveProfile } from "./player-state.js";

/** @typedef {import("../data/consumables.js").ConsumableSpec} ConsumableSpec */

const CONSUMABLE_COMPONENT = "gold:consumable";

/** @type {DataRegistry<string, ConsumableSpec>} */
export const consumableRegistry = new DataRegistry("Consumable");

for (const spec of BUILTIN_CONSUMABLES) {
  consumableRegistry.registerBuiltIn(spec.item, spec);
}

/** 注册消耗品组件与食用事件监听 */
export function initConsumableService() {
  system.beforeEvents.startup.subscribe(({ itemComponentRegistry }) => {
    itemComponentRegistry.registerCustomComponent(CONSUMABLE_COMPONENT, {});
  });

  world.afterEvents.worldLoad.subscribe(() => {
    for (const itemType of ItemTypes.getAll()) {
      if (itemType.id.startsWith("minecraft:") || consumableRegistry.has(itemType.id)) continue;
      try {
        const comp = new ItemStack(itemType).getComponent(CONSUMABLE_COMPONENT);
        if (!comp) continue;
        const params = /** @type {any} */ (comp.customComponentParameters.params);
        const spec = consumableRegistry.register(itemType.id, { ...params, item: itemType.id });
        registerConsumableQuality(spec);
      } catch (error) {
        console.warn(`[Gold Consumable] 加载 ${itemType.id} 失败: ${error}`);
      }
    }
  });

  world.afterEvents.itemCompleteUse.subscribe(({ source: player, itemStack }) => {
    let spec = consumableRegistry.get(itemStack.typeId);
    if (!spec || !player.isValid) return;
    try {
      const effect = readQuality(itemStack)?.effect;
      if (effect) spec = { ...effect };
    } catch {
      eventBus.emit("ui:notice", { player, text: "§e品质记录无效，本次按基础药效结算。" });
    }
    const profile = getProfile(player);
    if (profile.hp <= 0) return;

    if (spec.maxRealm !== undefined && profile.realm > spec.maxRealm) {
      eventBus.emit("ui:notice", { player, text: "§4§l[提示] 境界超出此物限制，未产生效果。" });
      return;
    }

    if (spec.breakthrough) {
      if (profile.realm > spec.breakthrough.maxRealm) {
        eventBus.emit("ui:notice", { player, text: "§4§l[提示] 食用失败，境界超出突破丹限制" });
        return;
      }
      if (requestBreakthrough(player)) {
        eventBus.emit("ui:notice", { player, text: "§a§l[提示] 食用成功，开始突破！" });
      }
      return;
    }

    const stats = getComputedStats(player);
    if (spec.hp) {
      const next = clampInt32(profile.hp + spec.hp);
      profile.hp = stats ? Math.min(stats.final.maxHealth, next) : next;
      // 草药直接扣生命。保留实际扣血量给剧情保命判定，致命时不再发放后续药效。
      if (profile.hp <= 0) {
        defeatPlayer(player, "服用" + (spec.name || itemStack.typeId) + "后气血耗尽");
        return;
      }
    }
    if (spec.mana) {
      const next = Math.max(0, profile.mana + spec.mana);
      profile.mana = stats ? Math.min(stats.final.maxMana, next) : next;
    }
    if (spec.shield) {
      profile.shield += spec.shield;
    }
    if (spec.insight && profile.learningTechnique && profile.techniqueRemaining > 0) {
      profile.techniqueRemaining = Math.max(0, profile.techniqueRemaining - spec.insight);
    }
    saveProfile(player, profile);

    if (spec.exp) grantCultivation(player, spec.exp);
    if (spec.expRange) {
      const [min, max] = spec.expRange;
      const base = min + Math.floor(Math.random() * (max - min + 1));
      grantCultivation(player, Math.floor(base * (spec.expMultiplier ?? 1)));
    }
    if (spec.effects) {
      for (const eff of spec.effects) {
        player.addEffect(eff.type, eff.seconds * 20, { amplifier: eff.amplifier, showParticles: false });
      }
    }
    const recovery = {};
    if (spec.buffs) {
      for (const { kind, power, seconds } of spec.buffs) {
        applyBuff(player, kind, power, seconds);
        if (kind !== "healthRegen" && kind !== "manaRegen") continue;
        const full = stats && (kind === "healthRegen" ? profile.hp >= stats.final.maxHealth : profile.mana >= stats.final.maxMana);
        recovery[kind] = { ...profile.buffs[kind], full };
      }
      if (spec.switchHotbarOnBuff && !isInTrial(player.id)) player.selectedSlotIndex = 0;
    }

    eventBus.emit("item:consumed", { player, spec, recovery });
  });
}
