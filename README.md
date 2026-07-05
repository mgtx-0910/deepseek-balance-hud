# DeepSeek Balance HUD

<p align="center">
  <strong>Real-time DeepSeek API balance in Claude Code's status bar</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/node-%3E%3D18-green?style=flat-square" alt="Node ≥18">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-green?style=flat-square" alt="MIT"></a>
</p>

---

一个轻量级的 Claude Code 插件，将 DeepSeek API 账户余额实时显示在状态栏（HUD）中。也支持独立命令行使用，无需 Claude Code。

## 功能

| | |
|---|---|
| **HUD 集成** | 余额自动显示在 Claude Code 状态栏，实时可见 |
| **静默刷新** | 作为 SessionStart hook 运行，后台静默更新 |
| **独立使用** | 不依赖 Claude Code，命令行直接查余额 |
| **智能密钥发现** | 自动从 `DEEPSEEK_API_KEY`、`ANTHROPIC_AUTH_TOKEN` 或 `settings.json` 读取 |
| **零依赖** | 纯 Node.js，无需 npm install |

## 快速开始

### 安装

```bash
# 克隆到 Claude Code 插件目录
git clone https://github.com/mgtx-0910/deepseek-balance-hud.git \
  ~/.claude/plugins/deepseek-balance-hud
```

### 命令行使用

```bash
# 查看余额
node ~/.claude/plugins/deepseek-balance-hud/fetch-balance.js --verbose

# JSON 输出（适合脚本）
node ~/.claude/plugins/deepseek-balance-hud/fetch-balance.js --json

# 静默刷新 snapshop 文件
node ~/.claude/plugins/deepseek-balance-hud/fetch-balance.js
```

输出示例：
```
[deepseek-balance] ¥17.83  (2026-07-05T10:30:47.294Z)
```

### HUD 集成

**第一步** — 在 `~/.claude/settings.json` 添加 SessionStart hook：

```json
{
  "hooks": {
    "SessionStart": [
      {
        "matcher": "*",
        "hooks": [
          {
            "type": "command",
            "command": "node ~/.claude/plugins/deepseek-balance-hud/fetch-balance.js",
            "shell": "bash",
            "timeout": 30
          }
        ]
      }
    ]
  }
}
```

**第二步** — 在 `~/.claude/plugins/claude-hud/config.json` 添加：

```json
{
  "display": {
    "externalUsagePath": "~/.claude/plugins/deepseek-balance-hud/.snapshots/balance.json",
    "externalUsageFreshnessMs": 600000
  }
}
```

配置完成后，每次启动 Claude Code 会话时自动刷新余额，状态栏会显示类似 `¥17.83` 的余额标识。

## CLI 参数

| 参数 | 说明 |
|------|------|
| （默认） | 静默模式，写入 snapshot 文件，无输出 |
| `--verbose`, `-v` | 打印余额到标准输出 |
| `--json`, `-j` | 输出完整的 JSON 余额数据 |
| `--output <path>`, `-o <path>` | 指定 snapshot 输出路径 |
| `--help`, `-h` | 显示帮助 |

## API 密钥

脚本按以下顺序自动查找密钥：

1. `DEEPSEEK_API_KEY` 环境变量
2. `ANTHROPIC_AUTH_TOKEN` 环境变量（通过 Anthropic 兼容接口使用 DeepSeek 时常见）
3. `~/.claude/settings.json` → `env.ANTHROPIC_AUTH_TOKEN`
4. `~/.claude/settings.local.json` → `env.DEEPSEEK_API_KEY`

## 数据文件

所有文件存储在 `~/.claude/plugins/deepseek-balance-hud/.snapshots/`：

```
.snapshots/
└── balance.json    # {"balance_label":"¥17.83","updated_at":"..."}
```

## 工作原理

```
SessionStart hook
       │
       ▼
fetch-balance.js ──HTTPS──► api.deepseek.com/user/balance
       │
       ▼
.snapshots/balance.json ◄── Claude HUD 读取并显示
```

每次 Claude Code 启动时，hook 触发脚本静默获取一次余额。HUD 每隔 `externalUsageFreshnessMs`（10 分钟）重新读取 snapshot 文件。

## 前置条件

- Node.js >= 18
- DeepSeek API 账户和密钥

## License

[MIT](LICENSE)
