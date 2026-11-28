#!/usr/bin/env node
import { exec } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");
const CACHE_DIR = path.join(__dirname, ".texture-cache");
const WORKSPACE_ROOT = path.resolve(__dirname, "../..");
const DEFAULT_PACK_DIR = path.join(WORKSPACE_ROOT, "4676087824317767838_behavior_packs_behavior_pack");

const UPSTREAM_BASES = [
  "https://raw.githubusercontent.com/Mojang/bedrock-samples/main/resource_pack",
  "https://cdn.jsdelivr.net/gh/Mojang/bedrock-samples@main/resource_pack",
];

let itemsDir = fs.existsSync(path.join(DEFAULT_PACK_DIR, "items"))
  ? path.join(DEFAULT_PACK_DIR, "items")
  : path.join(WORKSPACE_ROOT, "items");
let texturesDir = "";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

/** @param {string} dir @param {string} base */
function walkJson(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  /** @type {string[]} */
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkJson(full, base));
    else if (entry.name.endsWith(".json")) out.push(path.relative(base, full).replaceAll("\\", "/"));
  }
  return out.sort();
}

/** 扫描 items 目录中已存在的物品及已占用的 type 编号 */
function scanItems() {
  const files = walkJson(itemsDir);
  const usedTypes = { technique: {}, weapon: {}, armor: {} };
  const items = [];
  for (const rel of files) {
    try {
      const json = JSON.parse(fs.readFileSync(path.join(itemsDir, rel), "utf8"));
      const item = json["minecraft:item"];
      if (!item?.description?.identifier) continue;
      const comp = item.components ?? {};
      let kind = "other";
      if (comp["gold:technique"]) {
        kind = "technique";
        usedTypes.technique[comp["gold:technique"].type] = comp["gold:technique"].name || rel;
      } else if (comp["gold:weapon"]) {
        kind = "weapon";
        usedTypes.weapon[comp["gold:weapon"].type] = comp["gold:weapon"].name || rel;
      } else if (comp["gold:armor"]) {
        kind = "armor";
        usedTypes.armor[comp["gold:armor"].type] = comp["gold:armor"].name || rel;
      }
      items.push({ path: rel, id: item.description.identifier, kind });
    } catch {
      // 跳过非标准 JSON
    }
  }
  return { proxyVersion: 2, itemsDir, texturesDir, items, usedTypes };
}

/** 从可选资源包目录查找贴图 PNG */
/** @param {string} iconName */
function resolveTextureFile(iconName) {
  if (!texturesDir || !iconName) return null;
  const clean = iconName.replace(/[^a-zA-Z0-9_./-]/g, "");
  // 1. 尝试解析 item_texture.json
  const mapFile = path.join(texturesDir, "textures", "item_texture.json");
  if (fs.existsSync(mapFile)) {
    try {
      const data = JSON.parse(fs.readFileSync(mapFile, "utf8"));
      const entry = data?.texture_data?.[clean]?.textures;
      const texRel = Array.isArray(entry) ? entry[0] : entry;
      if (typeof texRel === "string") {
        const candidate = path.join(texturesDir, texRel.endsWith(".png") ? texRel : `${texRel}.png`);
        if (fs.existsSync(candidate)) return candidate;
      }
    } catch {
      // 忽略
    }
  }
  // 2. 直接按路径查找
  for (const rel of [
    path.join("textures", "items", `${clean}.png`),
    path.join("items", `${clean}.png`),
    `${clean}.png`,
  ]) {
    const full = path.join(texturesDir, rel);
    if (fs.existsSync(full)) return full;
  }
  return null;
}

/** 从本地缓存或 Mojang 官方仓库拉取并缓存原版基岩版贴图 */
/** @param {string} texRel */
async function fetchVanillaTexture(texRel) {
  const clean = texRel.replace(/^\/+/, "").replace(/[^a-zA-Z0-9_./-]/g, "").replace(/\.png$/i, "");
  if (!clean || clean.includes("..")) return null;
  const relPath = clean.startsWith("textures/") ? clean : `textures/items/${clean}`;
  const cacheFile = path.resolve(CACHE_DIR, `${relPath}.png`);
  if (!cacheFile.startsWith(CACHE_DIR)) return null;
  if (fs.existsSync(cacheFile)) return fs.readFileSync(cacheFile);

  const encoded = relPath.split("/").map(encodeURIComponent).join("/");
  for (const base of UPSTREAM_BASES) {
    try {
      const resp = await fetch(`${base}/${encoded}.png`, { signal: AbortSignal.timeout(8000) });
      if (!resp.ok) continue;
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length < 16) continue;
      fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
      fs.writeFileSync(cacheFile, buf);
      return buf;
    } catch {
      // 尝试下一个源
    }
  }
  return null;
}

/** @param {http.IncomingMessage} req */
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

/** @param {http.ServerResponse} res @param {number} code @param {unknown} payload */
function sendJson(res, code, payload) {
  res.writeHead(code, { "Content-Type": MIME[".json"] });
  res.end(JSON.stringify(payload));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  const pathname = url.pathname;

  try {
    if (pathname === "/api/config" && req.method === "GET") {
      return sendJson(res, 200, scanItems());
    }

    if (pathname === "/api/config" && req.method === "POST") {
      const body = await readBody(req);
      if (typeof body.itemsDir === "string" && body.itemsDir.trim()) {
        itemsDir = path.resolve(body.itemsDir.trim());
      }
      if (typeof body.texturesDir === "string") {
        texturesDir = body.texturesDir.trim() ? path.resolve(body.texturesDir.trim()) : "";
      }
      return sendJson(res, 200, scanItems());
    }

    if (pathname === "/api/item" && req.method === "GET") {
      const rel = url.searchParams.get("path") || "";
      const target = path.resolve(itemsDir, rel);
      if (!target.startsWith(path.resolve(itemsDir)) || !fs.existsSync(target)) {
        return sendJson(res, 404, { error: "文件不存在" });
      }
      const data = JSON.parse(fs.readFileSync(target, "utf8"));
      return sendJson(res, 200, { path: rel, data });
    }

    if (pathname === "/api/save" && req.method === "POST") {
      const body = await readBody(req);
      const rel = String(body.path || "").replaceAll("\\", "/").replace(/^\/+/, "");
      if (!rel || !rel.endsWith(".json") || rel.includes("..")) {
        return sendJson(res, 400, { error: "保存路径必须为 items 下的合法 .json 相对路径" });
      }
      const target = path.resolve(itemsDir, rel);
      if (!target.startsWith(path.resolve(itemsDir))) {
        return sendJson(res, 400, { error: "禁止写入 items 目录之外" });
      }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, JSON.stringify(body.data, null, 2) + "\n", "utf8");
      return sendJson(res, 200, { ok: true, fullPath: target, state: scanItems() });
    }

    if (pathname === "/api/shutdown" && req.method === "POST") {
      sendJson(res, 200, { ok: true });
      setTimeout(() => process.exit(0), 150);
      return;
    }

    if (pathname === "/api/texture" && req.method === "GET") {
      const name = url.searchParams.get("name") || "";
      const tex = url.searchParams.get("tex") || "";
      const localFile = resolveTextureFile(name);
      if (localFile) {
        res.writeHead(200, { "Content-Type": MIME[".png"], "Cache-Control": "public, max-age=3600" });
        return fs.createReadStream(localFile).pipe(res);
      }
      const buf = await fetchVanillaTexture(tex || name);
      if (!buf) {
        res.writeHead(404);
        return res.end();
      }
      res.writeHead(200, { "Content-Type": MIME[".png"], "Cache-Control": "public, max-age=86400" });
      return res.end(buf);
    }

    // 静态前端资源
    const staticRel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    const staticFile = path.resolve(PUBLIC_DIR, staticRel);
    if (!staticFile.startsWith(PUBLIC_DIR) || !fs.existsSync(staticFile)) {
      res.writeHead(404);
      return res.end("Not Found");
    }
    const ext = path.extname(staticFile);
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    fs.createReadStream(staticFile).pipe(res);
  } catch (error) {
    sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) });
  }
});

const PORT = Number(process.env.PORT || 4676);
const NO_OPEN = process.argv.includes("--no-open");

server.listen(PORT, "127.0.0.1", () => {
  const url = `http://127.0.0.1:${PORT}`;
  console.log(`[玄黄物品编辑器] 已启动: ${url}`);
  console.log(`[玄黄物品编辑器] 默认物品目录: ${itemsDir}`);
  if (!NO_OPEN) {
    const cmd = process.platform === "win32" ? `start "" "${url}"`
      : process.platform === "darwin" ? `open "${url}"`
      : `xdg-open "${url}"`;
    exec(cmd, () => {});
  }
});
