import { ActionFormData } from "@minecraft/server-ui";
import { eventBus } from "../core/event-bus.js";
import { productList } from "./crafting-view.js";
import { runFormSession, showForm } from "./form-engine.js";

export function layoutText(grid) {
  const rows = [0, 3, 6].map(i => grid.slice(i, i + 3).map((s, j) => s ? "§b[" + (i + j + 1) + "]" : "§8[  ]").join(" "));
  grid.forEach((s, i) => { if (s) rows.push("§f第" + (i + 1) + "格  " + productList([s])); });
  return rows.join("\n");
}

export function initCraftBook() {
  eventBus.on("craft:book", ({ player, recipes, station, close }) => {
    let selected;
    const started = runFormSession(player, "配方图鉴", async () => {
      try {
        while (player.isValid) {
          const list = new ActionFormData().title(station + " · 图鉴").body("选择配方查看摆法，放入材料后自动识别。");
          for (const r of recipes) list.button(r.name + "\n" + r.category + " " + r.minLevel + "级 · 灵力 " + r.cost);
          list.button("恢复自动提示");
          const i = (await showForm(player, list))?.selection;
          if (i === undefined) return;
          if (i === recipes.length) { selected = null; return; }
          const r = recipes[i];
          const detail = new ActionFormData().title(r.name).body([
            "§f" + r.category + " " + r.level + "级  " + (r.next ? "经验 " + r.exp + "/" + r.next : "已满级"),
            "§a每份产物  " + productList(r.products, 1, 27), layoutText(r.grid),
          ].join("\n")).button("显示摆料提示").button("返回");
          if ((await showForm(player, detail))?.selection === 0) { selected = r.id; return; }
        }
      } finally { close(selected); }
    });
    if (!started) close();
  });
}
