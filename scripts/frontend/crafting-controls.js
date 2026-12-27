import { system } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { eventBus } from "../core/event-bus.js";
import { CRAFT_ANIMATIONS, CRAFT_DIMENSIONS } from "../data/crafting.js";
import { showCraftGuide } from "./crafting-view.js";
import { showForm, showSchemaModal } from "./form-engine.js";

function request(player, action, data = {}) {
  let result;
  eventBus.emit("craft:admin", { player, action, ...data, respond: value => { result = value; } });
  if (!result || result.error) throw new Error(result?.error ?? "合成服务暂不可用");
  return result;
}

async function menu(player, title, body, options, allowBack = true) {
  const form = new ActionFormData().title(title).body(body);
  for (const option of options) form.button(option);
  const back = allowBack && !options.includes("返回") && !options.includes("取消");
  if (back) form.button("§7返回");
  const selection = (await showForm(player, form))?.selection;
  return selection === options.length ? undefined : selection;
}

const text = (key, label, defaultValue = "") => ({ key, label, type: "text", required: true, defaultValue });
const dimensionHint = "§7维度 1 主世界（默认） / 2 地狱 / 3 末地§r";
function coords(p) {
  if (!p) return "";
  const number = CRAFT_DIMENSIONS.indexOf(p.dimension) + 1;
  if (!number) throw new Error("无效维度 " + p.dimension);
  return [p.x, p.y, p.z, number].join(" ");
}

function position(value) {
  const parts = value.trim().split(/[\s,，]+/);
  if (![3, 4].includes(parts.length) || !parts.slice(0, 3).every(v => /^-?\d+$/.test(v) && Number.isSafeInteger(Number(v)))) {
    throw new Error("坐标请填整数 x y z，可追加维度编号");
  }
  const [x, y, z] = parts.slice(0, 3).map(Number);
  const code = parts[3] || "1";
  if (!/^[123]$/.test(code)) throw new Error("维度请填 1 主世界、2 地狱或 3 末地，留空默认 1");
  return { x, y, z, dimension: CRAFT_DIMENSIONS[Number(code) - 1] };
}

function animationFields(choices) {
  return Object.entries(CRAFT_ANIMATIONS).map(([key, presets], i) => ({
    key, type: "dropdown", label: ["过程动画", "成功动画", "失败动画"][i],
    options: ["关闭", ...Object.values(presets).map(p => p.name)],
    defaultValue: 1 + Object.keys(presets).indexOf(choices[key]),
  }));
}
function animations(data) {
  return Object.fromEntries(Object.entries(CRAFT_ANIMATIONS).map(([k, presets]) =>
    [k, Object.keys(presets)[data[k] - 1] ?? ""]));
}


export { menu, request, text, coords, position, dimensionHint, showSchemaModal };
export const int = (key, label, defaultValue, min = 0, max = 2147483647) =>
  ({ key, label, defaultValue, min, max, type: "int", required: true });
export const toggle = (key, label, defaultValue = false) => ({ key, label, defaultValue, type: "toggle" });
export const pick = (key, label, options, defaultValue = 0) => ({ key, label, type: "dropdown", options, defaultValue });
export const fmt = n => Number(n.toFixed(2));
export const title = station => station.name || station.id;
export function nextId(list, prefix) {
  let n = 1;
  while (list.some(s => s.id === prefix + n)) n++;
  return prefix + n;
}

export async function confirm(player, body, action = "确认删除") {
  return await menu(player, "请确认", body, ["返回", "§c" + action]) === 1;
}

export async function animationForm(player, choices, previewOnly = false) {
  const fields = animationFields(choices);
  if (!previewOnly) fields.push(toggle("anchor", "联动台上预置的空重生锚", choices.useAnchor));
  const values = await showSchemaModal(player, "合成动画", fields, previewOnly ? "丹炉试播" : "保存");
  if (!values) return;
  if (!previewOnly) return { animations: animations(values), useAnchor: values.anchor };
  const chosen = animations(values);
  try {
    request(player, "preview", { choices: chosen });
  } catch (error) {
    await menu(player, "无法试播", error.message, ["返回"]);
    return;
  }
  await system.waitTicks((CRAFT_ANIMATIONS.process[chosen.process]?.duration ?? 0) + 15);
}

// 取按下时的目标，松开才提交。每五刻刷新识别结果，长按不会误登记。
export async function capture(player, heading, probe, accept) {
  const id = player.id;
  let ready = !player.isSneaking, pressed, sample, last = system.currentTick, message;
  try {
    while (player.isValid && system.currentTick - last < 1200) {
      const tick = system.currentTick;
      if (pressed !== undefined && tick - pressed >= 20) return;
      if (pressed === undefined && (!sample || tick % 5 === 0 || (ready && player.isSneaking))) {
        sample = probe();
        showCraftGuide(id, ["§6" + heading, ...sample.lines, message ?? "§e点按潜行确认 · 长按 1 秒结束"]);
      }
      if (ready && player.isSneaking) {
        ready = false;
        pressed = last = tick;
      } else if (!player.isSneaking) {
        ready = true;
        if (pressed !== undefined) {
          pressed = undefined;
          if (sample.value) {
            const result = accept(sample.value);
            if (result.done) return result.value;
            message = result.message;
          } else message = undefined;
          sample = undefined;
        }
      }
      if (tick - last >= 40) message = undefined;
      await system.waitTicks(1);
    }
  } finally { showCraftGuide(id); }
}
