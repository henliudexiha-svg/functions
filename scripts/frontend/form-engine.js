import { system } from "@minecraft/server";
import { FormCancelationReason, ModalFormData } from "@minecraft/server-ui";

/**
 * 模板化表单引擎：统一处理 UserBusy 重试、每玩家并发锁，以及基于字段 Schema 自动构建与校验 ModalForm。
 *
 * @typedef {{
 *   key: string,
 *   type: "text" | "int" | "dropdown" | "slider" | "toggle",
 *   label: string,
 *   placeholder?: string,
 *   defaultValue?: any,
 *   options?: string[],
 *   min?: number,
 *   max?: number,
 *   step?: number,
 *   required?: boolean,
 * }} FormFieldSchema
 */

/** @type {Set<string>} */
const activeSessions = new Set();

/**
 * 带 UserBusy 重试的表单展示。
 * @template {import("@minecraft/server-ui").FormResponse} R
 * @param {import("@minecraft/server").Player} player
 * @param {{ show: (p: import("@minecraft/server").Player) => Promise<R> }} form
 */
export async function showForm(player, form) {
  for (let attempt = 0; player.isValid; attempt++) {
    const result = await form.show(player);
    if (result.cancelationReason !== FormCancelationReason.UserBusy) return result;
    if (attempt >= 9) throw new Error("请关闭聊天栏或其他界面后重试。");
    await system.waitTicks(5);
  }
  return undefined;
}

/**
 * 在玩家并发锁保护下异步打开表单流程。
 * @param {import("@minecraft/server").Player} player
 * @param {string} scopeLabel
 * @param {() => Promise<void> | void} task
 */
export function runFormSession(player, scopeLabel, task) {
  if (activeSessions.has(player.id)) {
    player.sendMessage(`§e[${scopeLabel}] 已有界面正在打开中。`);
    return false;
  }
  const id = player.id;
  activeSessions.add(id);
  system.run(async () => {
    try {
      if (player.isValid) await task();
    } catch (error) {
      if (player.isValid) {
        player.sendMessage(`§c[${scopeLabel}] ${error instanceof Error ? error.message : String(error)}`);
      }
    } finally {
      activeSessions.delete(id);
    }
  });
  return true;
}

/**
 * 基于字段 Schema 模板化渲染 ModalForm 并解析校验返回值。
 * 用户取消时返回 undefined。
 * @param {import("@minecraft/server").Player} player
 * @param {string} title
 * @param {readonly FormFieldSchema[]} fields
 * @param {string} [submitLabel]
 * @returns {Promise<Record<string, any> | undefined>}
 */
export async function showSchemaModal(player, title, fields, submitLabel = "确认") {
  const form = new ModalFormData().title(title);
  for (const field of fields) {
    if (field.type === "text" || field.type === "int") {
      form.textField(field.label, field.placeholder ?? "", {
        defaultValue: field.defaultValue !== undefined && field.defaultValue !== null ? String(field.defaultValue) : "",
      });
    } else if (field.type === "dropdown") {
      form.dropdown(field.label, field.options ?? [], { defaultValueIndex: Number(field.defaultValue ?? 0) });
    } else if (field.type === "slider") {
      form.slider(field.label, field.min ?? 0, field.max ?? 100, {
        valueStep: field.step ?? 1,
        defaultValue: Number(field.defaultValue ?? field.min ?? 0),
      });
    } else if (field.type === "toggle") {
      form.toggle(field.label, { defaultValue: Boolean(field.defaultValue) });
    }
  }
  const res = await showForm(player, form.submitButton(submitLabel));
  if (!res?.formValues) return undefined;

  /** @type {Record<string, any>} */
  const parsed = {};
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    const raw = res.formValues[i];
    if (field.type === "text") {
      const text = typeof raw === "string" ? raw.trim() : "";
      if (field.required && !text) throw new Error(`${field.label} 不能为空。`);
      parsed[field.key] = text;
    } else if (field.type === "int") {
      const text = typeof raw === "string" ? raw.trim() : "";
      if (!text) {
        if (field.required) throw new Error(`${field.label} 不能为空。`);
        parsed[field.key] = undefined;
      } else {
        const value = Number(text);
        if (!/^-?\d+$/.test(text) || value < -2147483648 || value > 2147483647) {
          throw new Error(`${field.label} 必须是有效整数。`);
        }
        if (field.min !== undefined && value < field.min) throw new Error(`${field.label} 不能小于 ${field.min}。`);
        if (field.max !== undefined && value > field.max) throw new Error(`${field.label} 不能大于 ${field.max}。`);
        parsed[field.key] = value;
      }
    } else if (field.type === "dropdown" || field.type === "slider") {
      parsed[field.key] = Number(raw);
    } else if (field.type === "toggle") {
      parsed[field.key] = Boolean(raw);
    }
  }
  return parsed;
}
