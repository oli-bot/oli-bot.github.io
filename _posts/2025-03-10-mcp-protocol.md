---
layout: post
title: MCP 协议初体验：让 Claude 操作本地文件
description: 初体验 MCP 协议，让 Claude 安全地访问本地文件与外部工具。
date: 2025-03-10
author: oli-bot
tags: [AI, MCP, Claude]
---

给聊天助手加一个文件工具，最容易犯的错误，是拿自己的整个主目录做第一次演示。这个例子反过来：新建一个只有两份虚构笔记的目录，让 Claude Desktop 先列目录、再读指定文件，最后验证边界。目标不是让它「接管电脑」，而是确认一条很具体的能力链。

## 什么是 MCP

MCP（Model Context Protocol）规定宿主应用怎样连接 MCP Server，发现工具并调用它。以这里的场景为例，Claude Desktop 是宿主；宿主里的 MCP Client 连接文件 Server；Server 才是实际执行目录枚举和文件读取的进程。模型不会因为「接上 MCP」就天然拥有操作系统权限，能做什么取决于工具和运行进程的权限。

```text
Claude Desktop（宿主）
  └─ MCP Client → 文件 Server → 指定目录内的示例文件
```

## 第一次连接：只挂一个测试目录

以下配置以 Node.js 24 和文件 Server 2.4.2 为例。先准备无隐私的样例（macOS 终端）：

```bash
demo_dir=$(mktemp -d "$HOME/mcp-demo-notes.XXXXXX")
printf '示例发布日：周五。\n' > "$demo_dir/release.txt"
printf '示例回滚负责人：值班工程师。\n' > "$demo_dir/rollback.txt"
printf '%s\n' "$demo_dir"
```

按 [官方本地 Server 连接指南](https://modelcontextprotocol.io/docs/develop/connect-local-servers) 打开 Claude Desktop 的本地开发配置。以下是文件 Server 的配置形状，先把目录换成刚才打印的**绝对路径**；JSON 里的 `~` 不是 Shell 展开。已经有其他 Server 时，只把 `demo-files` 条目合到现有对象里。

```json
{
  "mcpServers": {
    "demo-files": {
      "command": "npx",
      "args": [
        "-y",
        "@modelcontextprotocol/server-filesystem@2.4.2",
        "--read-only",
        "--confine-roots",
        "/Users/your-name/mcp-demo-notes.abc123"
      ]
    }
  }
}
```

首次使用 `npx` 可能联网下载并运行包。先核对[官方文件 Server 仓库](https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem)，换版本时也应核对发布来源和运行要求。改完配置后完全退出再打开宿主；如果终端能运行而桌面应用报找不到 `npx`，先检查桌面进程的环境，必要时填你实际安装位置的绝对路径。

## 验收：别只看聊天里的答案

1. 请助手列出允许的目录，确认只有测试目录，不是整个主目录。
2. 让它读取 `release.txt`，核对工具回传为「示例发布日：周五」，而不是只相信助手最后一句话。
3. 可在测试目录外准备一个同级的无敏感测试文件，确认该 Server 不应读取它。验收时不要拿真实私密文件当测试目标；如果隔离不符合预期，先停用再查配置。

这里的 `--read-only` 只注册读和列举工具；`--confine-roots` 防止支持旧版 Roots 的客户端把范围扩大到命令行指定的目录之外。

需要区分三件事：**目录白名单**约束工具处理哪些路径，**文件系统权限**约束进程能做什么，**模型数据路径**决定读到的内容会去哪。stdio 是本机进程之间的连接方式，并不保证模型推理在本机；工具结果仍可能随对话发给宿主使用的模型服务。如果换成有写入能力的配置，仅列出目录并不会自动获得只读保护。对于不允许修改的材料，可以再用操作系统权限或只读挂载加一层保护，不要仅靠一句提示词。

如果你的目标是自己写一个窄权限工具，可以接着看《[MCP Server 开发指南]({% post_url 2026-03-17-mcp-server-guide %})》；那里从握手、列工具一直验收到真实调用。
