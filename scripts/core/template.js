/**
 * 通用模板渲染引擎。
 * 支持：
 * 1. 变量插值：{{key}} 或 {{nested.key}}
 * 2. 条件段：{{#if key}}...{{/if}}（当 key 为真值或非空字符串时保留）
 * 3. USF 兼容占位符：/name, /pos, /dimension, /health, /level, /count, /board.<obj>.score
 */

/**
 * @param {Record<string, any>} data
 * @param {string} path
 */
function resolvePath(data, path) {
  let current = data;
  for (const segment of path.split(".")) {
    if (current == null || typeof current !== "object") return undefined;
    current = current[segment];
  }
  return current;
}

/**
 * 渲染声明式模板字符串。
 * @param {string} template
 * @param {Record<string, any>} context
 * @returns {string}
 */
export function renderTemplate(template, context = {}) {
  let output = template.replace(/\{\{#if\s+([\w.]+)\}\}([\s\S]*?)\{\{\/if\}\}/g, (_, key, body) => {
    const value = resolvePath(context, key);
    return value ? renderTemplate(body, context) : "";
  });
  output = output.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, key) => {
    const value = resolvePath(context, key);
    return value === undefined || value === null ? "" : String(value);
  });
  return output;
}

/**
 * 渲染多行模板，自动过滤空行（若某行全部由空条件块产生）。
 * @param {readonly (string | false | null | undefined)[]} lines
 * @param {Record<string, any>} context
 * @returns {string}
 */
export function renderLines(lines, context = {}) {
  const result = [];
  for (const line of lines) {
    if (!line) continue;
    const rendered = renderTemplate(line, context);
    if (rendered !== "") result.push(rendered);
  }
  return result.join("\n");
}

/**
 * 兼容 USF 菜单变量格式（\n、/name、/board.<id>.score）同时支持 {{var}}。
 * @param {string} text
 * @param {Record<string, string | number>} vars
 * @param {(key: string) => number} [readBoard]
 * @returns {string}
 */
export function renderUsfText(text, vars, readBoard = () => 0) {
  const unescaped = text.replaceAll("\\n", "\n");
  const withUsf = unescaped.replace(
    /\/board\.([^\s/]+?)\.score|\/(name|pos|dimension|health|level|count)(?![\w.])/g,
    (_, boardKey, varKey) => (boardKey ? String(readBoard(boardKey)) : String(vars[varKey] ?? "")),
  );
  return renderTemplate(withUsf, vars);
}
