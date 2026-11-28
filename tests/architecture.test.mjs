import assert from "node:assert/strict";
import { test } from "node:test";
import { computePlayerStats } from "../scripts/backend/stat-pipeline.js";
import { EventBus } from "../scripts/core/event-bus.js";
import { DataRegistry } from "../scripts/core/registry.js";
import { renderLines, renderTemplate, renderUsfText } from "../scripts/core/template.js";
import { normalizeAttributes } from "../scripts/data/attributes.js";
import { getRealm } from "../scripts/data/realms.js";
import { resolveWeatherByRoll } from "../scripts/data/weather.js";

test("EventBus dispatches payloads and supports unsubscribe", () => {
  const bus = new EventBus();
  const seen = [];
  const off = bus.on("ping", (p) => seen.push(p));
  bus.emit("ping", 1);
  off();
  bus.emit("ping", 2);
  assert.deepEqual(seen, [1]);
});

test("template engine renders interpolation, conditionals, and USF vars", () => {
  const tpl = "修士 {{name}}{{#if treasure}} 奇物{{treasure}}{{/if}} 突破！";
  assert.equal(renderTemplate(tpl, { name: "韩立", treasure: "【虬龙枝】" }), "修士 韩立 奇物【虬龙枝】 突破！");
  assert.equal(renderTemplate(tpl, { name: "韩立", treasure: "" }), "修士 韩立 突破！");

  const lines = renderLines(["第一行 {{a}}", "{{#if show}}第二行{{/if}}", "第三行"], { a: 1, show: false });
  assert.equal(lines, "第一行 1\n第三行");

  const usf = renderUsfText("玩家:/name\\n灵石:/board.spiritStone.score {{extra}}", { name: "张三", extra: "OK" }, (k) => (k === "spiritStone" ? 88 : 0));
  assert.equal(usf, "玩家:张三\n灵石:88 OK");
});

test("DataRegistry protects built-in entries by default and validates input", () => {
  const reg = new DataRegistry("Test", (v) => ({ ...v, ok: true }));
  reg.registerBuiltIn("a", { n: 1 });
  assert.equal(reg.get("a").ok, true);
  assert.throws(() => reg.register("a", { n: 2 }));
  reg.register("a", { n: 3 }, { allowOverrideBuiltIn: true });
  assert.equal(reg.get("a").n, 3);
});

test("stat pipeline aggregates realm, treasure, technique, equipment, and buffs cleanly", () => {
  const computed = computePlayerStats({
    realmLevel: 5, // 筑基初期: maxHealth 1000, attack 70, defense 20, healthRegen 15
    treasureId: 1, // 虬龙枝: maxHealth +500, maxMana +100, healthRegen +20, manaRegen +10
    technique: {
      type: 10,
      attributes: normalizeAttributes({ hp2: 400, atk: 20 }),
      baseDivisors: { attack: 10 }, // floor(70 / 10) = 7 -> (20 + 7) * 2 / 2 = 27
      scaleWithOnline: ["maxHealth"], // 400 * 2(online) * 2(treasureBonus) / 2(peers) = 800
      treasureBonus: { type: 1, multiplier: 2 },
    },
    learningTechnique: false,
    techniquePeers: 2,
    onlineCount: 2,
    equipmentStats: { attack: 50, defense: 15 },
    buffs: { attack: { power: 30, remaining: 60 }, defense: { power: 10, remaining: 0 } },
  });

  // maxHealth: 1000(realm) + 500(treasure) + 800(tech) = 2300
  assert.equal(computed.base.maxHealth, 2300);
  assert.equal(computed.final.maxHealth, 2300);
  // attack: 70(realm) + 27(tech) = 97 base; + 50(eq) + 30(buff) = 177 final
  assert.equal(computed.base.attack, 97);
  assert.equal(computed.equipment.attack, 50);
  assert.equal(computed.buffs.attack, 30);
  assert.equal(computed.final.attack, 177);
  // expired defense buff should not apply
  assert.equal(computed.buffs.defense, 0);
  assert.equal(computed.final.defense, 35);
});

test("stat pipeline skips technique bonus while still learning", () => {
  const computed = computePlayerStats({
    realmLevel: 1,
    treasureId: 0,
    technique: { type: 1, attributes: { attack: 100 } },
    learningTechnique: true,
  });
  assert.equal(computed.final.attack, getRealm(1).stats.attack);
});

test("weather table resolves all boundary rolls", () => {
  assert.equal(resolveWeatherByRoll(1).id, "sunny_a");
  assert.equal(resolveWeatherByRoll(520).id, "thunder");
  assert.equal(resolveWeatherByRoll(575).bloodMoon, true);
  assert.equal(resolveWeatherByRoll(650).regenIntervalSeconds, 10);
  assert.equal(resolveWeatherByRoll(725).regenIntervalSeconds, 3);
  assert.equal(resolveWeatherByRoll(1000).id, "sunny_b");
});
