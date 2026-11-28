# 玄黄纪元项目规则

## 架构约定

- 目标为 Minecraft 基岩版 `1.21.130`，使用稳定版 `@minecraft/server` `2.4.0` 与 `@minecraft/server-ui` `2.0.0`。
- **数据驱动**：玩法配置统一收敛在 `scripts/data/` 与物品自定义组件声明中，避免在逻辑代码和 `.mcfunction` 中散落硬编码。
- **前后端解耦**：`scripts/backend/` 为 SAPI 后端领域服务，以 `DynamicProperty` 为唯一真值来源（计分板仅作只读兼容镜像）；`scripts/frontend/` 为模板化表现层与统一表单交互层，通过 `scripts/core/event-bus.js` 与后端解耦通信。
- **MCFunction 边界**：`functions/` 仅保留地图/剧情强绑定的薄触发层，通过 `scriptevent gold:*` 网关与 SAPI 后端交互。

## 验证和交付

- 用户负责 Minecraft 游戏内测试。改动后运行 `node --test tests/*.test.mjs` 等离线检查，说明验证内容并标出待游戏内确认的行为。
- Git 提交和推送按用户授权执行。用户要求提交时，提交说明用中文。
