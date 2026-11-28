const REALM_OPTIONS = [
  [1, "练气初期"], [2, "练气中期"], [3, "练气后期"], [4, "练气圆满"],
  [5, "筑基初期"], [6, "筑基中期"], [7, "筑基后期"], [8, "筑基圆满"],
  [9, "金丹初期"], [10, "金丹中期"], [11, "金丹后期"], [12, "金丹圆满"],
  [13, "元婴初期"], [14, "元婴中期"], [15, "元婴后期"], [16, "元婴圆满"],
  [17, "化神初期"], [18, "化神中期"], [19, "化神后期"], [20, "化神圆满"],
];

const ATTRIBUTES = [
  { id: "maxHealth", label: "生命上限", legacy: "hp2" },
  { id: "maxMana", label: "灵力上限", legacy: "ll2" },
  { id: "attack", label: "攻击力", legacy: "atk" },
  { id: "defense", label: "防御力", legacy: "fy" },
  { id: "healthRegen", label: "回血", legacy: "hx" },
  { id: "manaRegen", label: "回灵", legacy: "hl" },
  { id: "lifeSteal", label: "吸血率(%)", legacy: "xx" },
  { id: "criticalChance", label: "暴击率(%)", legacy: "bj" },
  { id: "criticalDamage", label: "暴击加成(%)", legacy: "bs" },
  { id: "criticalResistance", label: "免暴率(%)", legacy: "mb" },
  { id: "criticalDamageReduction", label: "爆伤减免(%)", legacy: "bsjm" },
  { id: "evasion", label: "闪避率(%)", legacy: "sb" },
  { id: "accuracy", label: "命中率(%)", legacy: "mz" },
  { id: "trueDamage", label: "真伤", legacy: "zs" },
  { id: "mitigation", label: "减伤率(%)", legacy: "atkjm" },
  { id: "luck", label: "幸运", legacy: "xy" },
];

const MC_COLORS = {
  "0": "#000000", "1": "#0000aa", "2": "#00aa00", "3": "#00aaaa",
  "4": "#aa0000", "5": "#aa00aa", "6": "#ffaa00", "7": "#aaaaaa",
  "8": "#555555", "9": "#5555ff", a: "#55ff55", b: "#55ffff",
  c: "#ff5555", d: "#ff55ff", e: "#ffff55", f: "#ffffff", g: "#ddd605",
};

const PALETTE_ITEMS = [
  ["§f", "白", "#ffffff"], ["§7", "灰", "#aaaaaa"], ["§a", "绿", "#55ff55"], ["§2", "深绿", "#00aa00"],
  ["§b", "青", "#55ffff"], ["§3", "深青", "#00aaaa"], ["§9", "蓝", "#5555ff"], ["§e", "黄", "#ffff55"],
  ["§6", "金", "#ffaa00"], ["§g", "矿金", "#ddd605"], ["§c", "红", "#ff5555"], ["§4", "深红", "#aa0000"],
  ["§d", "粉", "#ff55ff"], ["§5", "紫", "#aa00aa"], ["§l", "粗体", null], ["§o", "斜体", null], ["§r", "重置", null],
];

/** 全部 504 个 Minecraft 官方基岩版 item_texture.json 原生可用图标（由 vanilla-icons.js 提供） */
const VANILLA_ICONS = Array.isArray(window.VANILLA_ICONS) ? window.VANILLA_ICONS : [];
const VANILLA_TEX_BY_ICON = new Map(VANILLA_ICONS.map((v) => [v.icon, v.tex]));

function localTextureApiUrl(iconName) {
  const clean = String(iconName || "").replace(/^minecraft:/, "").trim();
  if (!clean) return "";
  const texPath = VANILLA_TEX_BY_ICON.get(clean) || `textures/items/${clean}`;
  return `/api/texture?name=${encodeURIComponent(clean)}&tex=${encodeURIComponent(texPath)}`;
}

const FALLBACK_SVGS = {
  technique: "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect x="3" y="2" width="10" height="12" fill="#6b3e26"/><rect x="4" y="3" width="8" height="10" fill="#a05a2c"/><rect x="5" y="4" width="6" height="8" fill="#f3e5ab"/><rect x="6" y="6" width="4" height="1" fill="#38bdf8"/><rect x="6" y="8" width="4" height="1" fill="#38bdf8"/><rect x="3" y="2" width="2" height="12" fill="#4a2816"/></svg>`),
  weapon: "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect x="11" y="2" width="3" height="3" fill="#7dd3fc"/><rect x="9" y="4" width="3" height="3" fill="#38bdf8"/><rect x="7" y="6" width="3" height="3" fill="#0ea5e9"/><rect x="5" y="8" width="3" height="3" fill="#0284c7"/><rect x="3" y="9" width="4" height="2" fill="#f59e0b"/><rect x="2" y="12" width="2" height="2" fill="#78350f"/></svg>`),
  armor: "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect x="2" y="3" width="4" height="4" fill="#94a3b8"/><rect x="10" y="3" width="4" height="4" fill="#94a3b8"/><rect x="4" y="4" width="8" height="9" fill="#cbd5e1"/><rect x="6" y="3" width="4" height="2" fill="#1e293b"/><rect x="6" y="7" width="4" height="4" fill="#38bdf8"/></svg>`),
};

const $ = (id) => document.getElementById(id);

let currentKind = "technique";
let serverState = { itemsDir: "", texturesDir: "", items: [], usedTypes: { technique: {}, weapon: {}, armor: {} } };
let customImageDataUrl = "";
let lastFocusedInput = null;

function showToast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove("show"), 2600);
}

/** 将 Minecraft § 颜色/样式代码转为安全的 HTML */
function renderMinecraftText(text) {
  const lines = String(text || "").split("\n");
  return lines.map((line) => {
    let color = "#ffffff";
    let bold = false;
    let italic = false;
    let out = "";
    let buf = "";
    const flush = () => {
      if (!buf) return;
      const escaped = buf.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const style = `color:${color};${bold ? "font-weight:700;" : ""}${italic ? "font-style:italic;" : ""}`;
      out += `<span style="${style}">${escaped}</span>`;
      buf = "";
    };
    for (let i = 0; i < line.length; i++) {
      if (line[i] === "§" && i + 1 < line.length) {
        const code = line[i + 1].toLowerCase();
        if (MC_COLORS[code]) {
          flush();
          color = MC_COLORS[code];
          bold = false;
          italic = false;
          i++;
          continue;
        }
        if (code === "l") { flush(); bold = true; i++; continue; }
        if (code === "o" || code === "i") { flush(); italic = true; i++; continue; }
        if (code === "r") { flush(); color = "#ffffff"; bold = false; italic = false; i++; continue; }
      }
      buf += line[i];
    }
    flush();
    return out || "&nbsp;";
  }).join("<br/>");
}

function readStatsMap() {
  const map = {};
  for (const attr of ATTRIBUTES) {
    const raw = $(`stat_${attr.id}`).value.trim();
    if (!raw) continue;
    const num = Number(raw);
    if (Number.isInteger(num)) map[attr.id] = num;
  }
  return map;
}

function buildItemJson() {
  const id = $("itemId").value.trim() || `${currentKind === "technique" ? "gf" : "gold"}:custom_item`;
  const group = $("menuGroup").value.trim() || "minecraft:itemGroup.name.bed";
  const normalizedGroup = group.includes(":") ? group : `minecraft:${group}`;
  const icon = $("iconName").value.trim() || "book_normal";
  const title = $("displayTitle").value;
  const lore = $("displayLore").value;
  const displayValue = lore ? `${title}\n${lore}` : title;
  const stats = readStatsMap();

  const components = {
    "minecraft:display_name": { value: displayValue },
    "minecraft:icon": icon,
  };
  if ($("glint").checked) components["minecraft:glint"] = true;

  if (currentKind === "technique") {
    const tech = {
      type: Number($("techType").value) || 201,
      name: $("techName").value.trim() || "未命名功法",
      tier: $("techTier").value.trim() || "§2练气",
      minRealm: Number($("techMinRealm").value) || 1,
      duration: Number($("techDuration").value) || 600,
      manaCost: Number($("techManaCost").value) || 0,
      attributes: stats,
    };
    const scaleOnline = $("techScaleOnline").value.split(",").map((s) => s.trim()).filter(Boolean);
    if (scaleOnline.length) tech.scaleWithOnline = scaleOnline;
    const tId = Number($("techTreasureId").value);
    const tMult = Number($("techTreasureMult").value);
    if (tId > 0 && tMult > 0) tech.treasureBonus = { type: tId, multiplier: tMult };
    components["gold:technique"] = tech;
  } else if (currentKind === "weapon") {
    const mode = $("weaponMode").value;
    const weapon = {
      type: Number($("weaponType").value) || 1001,
      name: $("weaponName").value.trim() || "未命名武器",
      cooldown: mode === "projectile" ? 0 : (Number($("weaponCooldown").value) || 0),
      stats,
    };
    const display = $("weaponDisplay").value.trim();
    if (display) weapon.display = display;
    if (mode === "projectile") {
      weapon.projectile = $("weaponProjectile").value.trim() || "minecraft:arrow";
    } else if (mode !== "melee") {
      weapon.skill = mode;
      weapon.display = "minecraft:fishing_rod";
    }
    components["minecraft:max_stack_size"] = 1;
    components["gold:weapon"] = weapon;
  } else if (currentKind === "armor") {
    const slot = $("armorSlot").value;
    components["minecraft:max_stack_size"] = 1;
    components["minecraft:wearable"] = { slot, protection: stats.defense ?? 0 };
    components["gold:armor"] = {
      type: Number($("armorType").value) || 1001,
      name: $("armorName").value.trim() || "未命名防具",
      stats,
    };
  }

  return {
    format_version: "1.21.130",
    "minecraft:item": {
      description: {
        identifier: id,
        menu_category: {
          category: currentKind === "technique" ? "items" : "equipment",
          group: normalizedGroup,
          is_hidden_in_commands: false,
        },
      },
      components,
    },
  };
}

function updateConflictBadges() {
  const check = (kind, inputId, badgeId) => {
    const val = $(inputId).value.trim();
    const badge = $(badgeId);
    const used = serverState.usedTypes?.[kind]?.[val];
    if (!val) {
      badge.textContent = "";
      badge.className = "badge";
    } else if (used) {
      badge.textContent = `⚠ 编号 ${val} 已占用（${used}）`;
      badge.className = "badge warn";
    } else {
      badge.textContent = `✓ 编号 ${val} 可用`;
      badge.className = "badge ok";
    }
  };
  check("technique", "techType", "typeConflictHint");
  check("weapon", "weaponType", "weaponConflictHint");
  check("armor", "armorType", "armorConflictHint");
}

function updatePreview() {
  const json = buildItemJson();
  const displayText = json["minecraft:item"].components["minecraft:display_name"].value;
  $("mcTooltip").innerHTML = renderMinecraftText(displayText);
  $("jsonOutput").textContent = JSON.stringify(json, null, 2);
  $("glintOverlay").style.display = $("glint").checked ? "block" : "none";
  $("previewMeta").textContent = `${json["minecraft:item"].description.identifier} · ${$("savePath").value.trim()}`;

  const iconImg = $("previewIcon");
  const iconName = $("iconName").value.trim();
  if (customImageDataUrl) {
    iconImg.onerror = null;
    iconImg.src = customImageDataUrl;
  } else if (iconName) {
    iconImg.onerror = () => { iconImg.onerror = null; iconImg.src = FALLBACK_SVGS[currentKind]; };
    iconImg.src = localTextureApiUrl(iconName);
  } else {
    iconImg.onerror = null;
    iconImg.src = FALLBACK_SVGS[currentKind];
  }
  updateConflictBadges();
}

function switchKind(kind, resetDefaults = false) {
  currentKind = kind;
  document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.kind === kind));
  document.querySelectorAll(".kind-panel").forEach((p) => p.classList.toggle("hidden", p.dataset.panel !== kind));
  if (resetDefaults) applyKindDefaults(kind);
  updatePreview();
}

function applyKindDefaults(kind) {
  if (kind === "technique") {
    $("itemId").value = "gf:new_technique";
    $("savePath").value = "gf/new_technique.json";
    $("iconName").value = "book_normal";
    $("menuGroup").value = "minecraft:itemGroup.name.bed";
    $("displayTitle").value = "§r[§aC§r] 九霄御雷诀§r";
    $("displayLore").value = "\n引九天雷霆淬炼肉身\n\n§e修行时间: 600s\n§e所需灵力: x5\n\n§9学习此功法可以：\n§9+80 攻击力\n§9+10% 暴击率";
    $("techName").value = "九霄御雷诀";
    $("techType").value = "201";
    $("techTier").value = "§7筑基";
    $("techMinRealm").value = "5";
    $("techDuration").value = "600";
    $("techManaCost").value = "5";
    clearStats();
    $("stat_attack").value = "80";
    $("stat_criticalChance").value = "10";
  } else if (kind === "weapon") {
    $("itemId").value = "gold:qingfeng_sword";
    $("savePath").value = "weapons/qingfeng_sword.json";
    $("iconName").value = "diamond_sword";
    $("menuGroup").value = "minecraft:itemGroup.name.sword";
    $("displayTitle").value = "§b§l青锋灵剑§r";
    $("displayLore").value = "\n§7剑气纵横三千里\n\n§6+45 攻击力\n§e+8% 暴击率";
    $("weaponName").value = "青锋灵剑";
    $("weaponType").value = "1001";
    $("weaponMode").value = "melee";
    $("weaponCooldown").value = "8";
    clearStats();
    $("stat_attack").value = "45";
    $("stat_criticalChance").value = "8";
  } else {
    $("itemId").value = "gold:xuantie_robe";
    $("savePath").value = "armor/xuantie_robe.json";
    $("iconName").value = "iron_chestplate";
    $("menuGroup").value = "minecraft:itemGroup.name.chestplate";
    $("displayTitle").value = "§7§l玄铁道袍§r";
    $("displayLore").value = "\n§7以百炼玄铁织就\n\n§a+35 防御力\n§c+300 生命上限";
    $("armorName").value = "玄铁道袍";
    $("armorType").value = "1001";
    $("armorSlot").value = "slot.armor.chest";
    clearStats();
    $("stat_defense").value = "35";
    $("stat_maxHealth").value = "300";
  }
}

function clearStats() {
  for (const attr of ATTRIBUTES) $(`stat_${attr.id}`).value = "";
}

function autoGenerateLore() {
  const stats = readStatsMap();
  const lines = [""];
  if (currentKind === "technique") {
    lines.push(`§e修行时间: ${$("techDuration").value || 600}s`);
    lines.push(`§e所需灵力: x${$("techManaCost").value || 0}`);
    lines.push("");
    lines.push("§9学习此功法可以：");
    for (const attr of ATTRIBUTES) {
      if (stats[attr.id] !== undefined) {
        const sign = stats[attr.id] >= 0 ? "+" : "";
        lines.push(`§9${sign}${stats[attr.id]}  ${attr.label}`);
      }
    }
  } else {
    lines.push(currentKind === "weapon" ? "§6武器属性：" : "§a防具属性：");
    for (const attr of ATTRIBUTES) {
      if (stats[attr.id] !== undefined) {
        const sign = stats[attr.id] >= 0 ? "+" : "";
        lines.push(`§f${sign}${stats[attr.id]} ${attr.label}`);
      }
    }
  }
  $("displayLore").value = lines.join("\n");
  updatePreview();
}

async function refreshServerState() {
  const res = await fetch("/api/config");
  serverState = await res.json();
  if (!serverState.proxyVersion) {
    showToast("⚠ 检测到后台仍是旧版进程，请关闭并重启 start-editor 后再刷新！");
  }
  const sel = $("existingSelect");
  sel.innerHTML = `<option value="">从已有 items/ 加载 (${serverState.items.length})...</option>`;
  for (const item of serverState.items) {
    const opt = document.createElement("option");
    opt.value = item.path;
    const tag = item.kind === "technique" ? "📜" : item.kind === "weapon" ? "⚔" : item.kind === "armor" ? "🛡" : "📦";
    opt.textContent = `${tag} ${item.path} (${item.id})`;
    sel.appendChild(opt);
  }
  updatePreview();
}

async function loadExistingItem(relPath) {
  if (!relPath) return;
  const res = await fetch(`/api/item?path=${encodeURIComponent(relPath)}`);
  const { data } = await res.json();
  const item = data?.["minecraft:item"];
  if (!item) return;
  const comp = item.components ?? {};

  $("itemId").value = item.description?.identifier ?? "";
  $("savePath").value = relPath;
  $("iconName").value = typeof comp["minecraft:icon"] === "string" ? comp["minecraft:icon"] : (comp["minecraft:icon"]?.textures?.default ?? "");
  $("menuGroup").value = item.description?.menu_category?.group ?? "";
  $("glint").checked = Boolean(comp["minecraft:glint"]);

  const disp = comp["minecraft:display_name"]?.value ?? "";
  const [first, ...rest] = disp.split("\n");
  $("displayTitle").value = first ?? "";
  $("displayLore").value = rest.join("\n");

  clearStats();
  const fillStats = (obj = {}) => {
    for (const attr of ATTRIBUTES) {
      const v = obj[attr.id] ?? obj[attr.legacy];
      if (v !== undefined) $(`stat_${attr.id}`).value = String(v);
    }
  };

  if (comp["gold:technique"]) {
    const t = comp["gold:technique"];
    switchKind("technique", false);
    $("techName").value = t.name ?? "";
    $("techType").value = t.type ?? "";
    $("techTier").value = t.tier ?? "§2练气";
    $("techMinRealm").value = t.minRealm ?? 1;
    $("techDuration").value = t.duration ?? 600;
    $("techManaCost").value = t.manaCost ?? 0;
    $("techScaleOnline").value = Array.isArray(t.scaleWithOnline) ? t.scaleWithOnline.join(",") : "";
    $("techTreasureId").value = t.treasureBonus?.type ?? "";
    $("techTreasureMult").value = t.treasureBonus?.multiplier ?? "";
    fillStats(t.attributes);
  } else if (comp["gold:weapon"]) {
    const w = comp["gold:weapon"];
    switchKind("weapon", false);
    $("weaponName").value = w.name ?? "";
    $("weaponType").value = w.type ?? "";
    $("weaponMode").value = w.skill ? w.skill : w.projectile ? "projectile" : "melee";
    $("weaponCooldown").value = w.cooldown ?? 10;
    $("weaponDisplay").value = w.display ?? "";
    $("weaponProjectile").value = w.projectile ?? "";
    fillStats(w.stats);
  } else if (comp["gold:armor"]) {
    const a = comp["gold:armor"];
    switchKind("armor", false);
    $("armorName").value = a.name ?? "";
    $("armorType").value = a.type ?? "";
    $("armorSlot").value = comp["minecraft:wearable"]?.slot ?? "slot.armor.chest";
    fillStats(a.stats);
  }
  updatePreview();
  showToast(`已加载 ${relPath}`);
}

function handleImageFile(file) {
  if (!file || !file.type.startsWith("image/")) return;
  const reader = new FileReader();
  reader.onload = () => {
    customImageDataUrl = String(reader.result || "");
    updatePreview();
  };
  reader.readAsDataURL(file);
}

function initUI() {
  // 渲染最低境界下拉框（同时显示数字与境界名）
  const realmSel = $("techMinRealm");
  for (const [lv, label] of REALM_OPTIONS) {
    const opt = document.createElement("option");
    opt.value = String(lv);
    opt.textContent = `${lv} - ${label}`;
    realmSel.appendChild(opt);
  }

  // 渲染调色板
  const pal = $("colorPalette");
  for (const [code, label, hex] of PALETTE_ITEMS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "swatch";
    btn.innerHTML = `${hex ? `<span class="dot" style="background:${hex}"></span>` : ""}${label}`;
    btn.onclick = () => {
      const target = lastFocusedInput ?? $("displayTitle");
      const start = target.selectionStart ?? target.value.length;
      const end = target.selectionEnd ?? target.value.length;
      target.value = target.value.slice(0, start) + code + target.value.slice(end);
      target.focus();
      target.setSelectionRange(start + code.length, start + code.length);
      updatePreview();
    };
    pal.appendChild(btn);
  }

  // 渲染属性输入网格
  const grid = $("statsGrid");
  for (const attr of ATTRIBUTES) {
    const wrap = document.createElement("label");
    wrap.innerHTML = `<span>${attr.label}</span><input id="stat_${attr.id}" type="number" placeholder="${attr.legacy}" />`;
    grid.appendChild(wrap);
  }

  // 监听焦点，方便点击颜色代码直接插入
  for (const id of ["displayTitle", "displayLore", "techTier"]) {
    $(id).addEventListener("focus", (e) => { lastFocusedInput = e.target; });
  }

  // 监听所有输入实时刷新预览
  document.querySelector(".editor-pane").addEventListener("input", updatePreview);
  document.querySelector(".editor-pane").addEventListener("change", updatePreview);

  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => switchKind(btn.dataset.kind, true));
  });

  $("existingSelect").addEventListener("change", (e) => loadExistingItem(e.target.value));
  $("autoDescBtn").addEventListener("click", autoGenerateLore);
  $("clearStatsBtn").addEventListener("click", () => { clearStats(); updatePreview(); });
  $("imageUpload").addEventListener("change", (e) => handleImageFile(e.target.files?.[0]));
  $("clearImageBtn").addEventListener("click", () => { customImageDataUrl = ""; updatePreview(); });

  // 拖拽图片到图标槽预览
  const slot = $("previewSlot");
  slot.addEventListener("dragover", (e) => { e.preventDefault(); slot.classList.add("dragover"); });
  slot.addEventListener("dragleave", () => slot.classList.remove("dragover"));
  slot.addEventListener("drop", (e) => {
    e.preventDefault();
    slot.classList.remove("dragover");
    handleImageFile(e.dataTransfer?.files?.[0]);
  });

  // 复制 / 下载 / 保存
  $("copyJsonBtn").addEventListener("click", async () => {
    await navigator.clipboard.writeText($("jsonOutput").textContent);
    showToast("已复制 JSON 到剪贴板");
  });

  $("downloadJsonBtn").addEventListener("click", () => {
    const blob = new Blob([$("jsonOutput").textContent + "\n"], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = ($("savePath").value.trim().split("/").pop()) || "item.json";
    a.click();
  });

  $("saveBtn").addEventListener("click", async () => {
    const relPath = $("savePath").value.trim();
    const res = await fetch("/api/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: relPath, data: buildItemJson() }),
    });
    const out = await res.json();
    if (!res.ok) return showToast(`保存失败：${out.error}`);
    serverState = out.state;
    await refreshServerState();
    showToast(`已保存至 ${relPath}`);
  });

  // 原版图标选择器（纯中文名 + ID 列表，极速查找）
  let activeCat = "all";
  let lastFilteredIcons = [];
  const selectIconEntry = (entry) => {
    customImageDataUrl = "";
    $("iconName").value = entry.icon;
    $("iconPickerDialog").close();
    updatePreview();
    showToast(`已选择原版图标：${entry.name ? `${entry.name} (${entry.icon})` : entry.icon}`);
  };
  const renderIconPicker = () => {
    const terms = $("iconSearch").value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const gridEl = $("vanillaIconGrid");
    gridEl.innerHTML = "";
    const filtered = VANILLA_ICONS.filter((entry) => {
      if (activeCat !== "all" && entry.cat !== activeCat) return false;
      if (!terms.length) return true;
      const hay = `${entry.name || ""} ${entry.icon}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
    lastFilteredIcons = filtered;
    $("iconCountBadge").textContent = `（共 ${filtered.length} / ${VANILLA_ICONS.length} 个）`;
    const frag = document.createDocumentFragment();
    for (const entry of filtered) {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "icon-tile";
      const img = document.createElement("img");
      img.alt = entry.name || entry.icon;
      img.loading = "lazy";
      img.onerror = () => { img.style.visibility = "hidden"; };
      img.src = localTextureApiUrl(entry.icon);
      const info = document.createElement("div");
      info.className = "tile-info";
      const nameSpan = document.createElement("span");
      nameSpan.className = "tile-name";
      nameSpan.textContent = entry.name || entry.icon;
      const idSpan = document.createElement("span");
      idSpan.className = "tile-id";
      idSpan.textContent = entry.icon;
      info.append(nameSpan, idSpan);
      tile.append(img, info);
      tile.onclick = () => selectIconEntry(entry);
      frag.appendChild(tile);
    }
    gridEl.appendChild(frag);
  };
  $("pickVanillaIconBtn").addEventListener("click", () => {
    renderIconPicker();
    $("iconPickerDialog").showModal();
    $("iconSearch").focus();
  });
  $("closeIconPickerBtn").addEventListener("click", () => $("iconPickerDialog").close());
  const applyIconZoom = (px) => {
    const clamped = Math.max(20, Math.min(64, Number(px) || 28));
    $("iconZoomRange").value = String(clamped);
    $("iconZoomLabel").textContent = `${clamped}px`;
    $("vanillaIconGrid").style.setProperty("--icon-size", `${clamped}px`);
    $("vanillaIconGrid").style.setProperty("--tile-min", `${Math.max(150, clamped + 140)}px`);
  };
  $("iconZoomRange").addEventListener("input", (e) => applyIconZoom(e.target.value));
  $("iconZoomOutBtn").addEventListener("click", () => applyIconZoom(Number($("iconZoomRange").value) - 8));
  $("iconZoomInBtn").addEventListener("click", () => applyIconZoom(Number($("iconZoomRange").value) + 8));
  $("iconMaximizeBtn").addEventListener("click", () => {
    const dlg = $("iconPickerDialog");
    const maximized = dlg.classList.toggle("maximized");
    $("iconMaximizeBtn").textContent = maximized ? "🗗 还原窗口" : "⛶ 放大窗口";
  });
  $("iconSearch").addEventListener("input", renderIconPicker);
  $("iconSearch").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && lastFilteredIcons.length > 0) {
      e.preventDefault();
      selectIconEntry(lastFilteredIcons[0]);
    }
  });
  $("iconCats").addEventListener("click", (e) => {
    const btn = e.target.closest(".cat-btn");
    if (!btn) return;
    activeCat = btn.dataset.cat;
    $("iconCats").querySelectorAll(".cat-btn").forEach((b) => b.classList.toggle("active", b === btn));
    renderIconPicker();
  });

  // 一键关闭本地服务
  $("shutdownBtn").addEventListener("click", async () => {
    try {
      await fetch("/api/shutdown", { method: "POST" });
      showToast("本地编辑器服务已关闭，可直接关掉此标签页。");
    } catch {
      showToast("服务已停止。");
    }
  });

  // 目录配置弹窗
  $("configBtn").addEventListener("click", () => {
    $("cfgItemsDir").value = serverState.itemsDir;
    $("cfgTexturesDir").value = serverState.texturesDir;
    $("configDialog").showModal();
  });
  $("cfgSaveBtn").addEventListener("click", async () => {
    const res = await fetch("/api/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        itemsDir: $("cfgItemsDir").value,
        texturesDir: $("cfgTexturesDir").value,
      }),
    });
    serverState = await res.json();
    await refreshServerState();
    showToast("目录设置已更新");
  });

  applyKindDefaults("technique");
  refreshServerState();
}

initUI();
