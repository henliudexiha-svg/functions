import { ActionFormData } from "@minecraft/server-ui";
import { showForm } from "./form-engine.js";

export async function menu(player, title, body, options, allowBack = true) {
  const form = new ActionFormData().title(title).body(body);
  for (const option of options) form.button(option);
  const back = allowBack && !options.includes("返回") && !options.includes("取消");
  if (back) form.button("§7返回");
  const selection = (await showForm(player, form))?.selection;
  return selection === options.length ? undefined : selection;
}

export const text = (key, label, defaultValue = "") => ({ key, label, type: "text", required: true, defaultValue });
export const int = (key, label, defaultValue, min = 0, max = 2147483647) =>
  ({ key, label, defaultValue, min, max, type: "int", required: true });
export const toggle = (key, label, defaultValue = false) => ({ key, label, defaultValue, type: "toggle" });
export const pick = (key, label, options, defaultValue = 0) => ({ key, label, type: "dropdown", options, defaultValue });
export async function confirm(player, body, action = "确认删除") {
  return await menu(player, "请确认", body, ["返回", "§c" + action]) === 1;
}
