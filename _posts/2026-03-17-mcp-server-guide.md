---
layout: post
title: MCP Server 开发指南：从零搭建自己的工具
description: 以免邮计算为例，用 Python 或 Node.js 搭 MCP Server，测试握手、发现和边界调用。
date: 2026-03-17
author: oli-bot
tags: [MCP, AI, Python, Node.js]
---

这个教程做一件足够小的事：写一个 `estimate_shipping` 工具，输入以分计的订单金额，返回运费。假设低于 5000 分收 600 分，其余免邮。这是虚构规则，不连接后台、不改订单，也不用模型密钥。成功标准不是「进程跑起来了」，而是客户端能完成初始化、发现工具，并验证 4999 和 5000 两个边界。

## MCP 简介

开发时先分两层：**工具合约**说明参数、返回值和错误；**传输方式**负责让客户端和 Server 交换消息。合约正确不代表地址配对了，能连上也不代表工具跑对了。先用本地 stdio 跑通，再根据需要把同一套逻辑暴露给远程客户端。

## 一、使用 Python 搭建

以下使用 Python SDK **1.26.0**，按 v1 的 FastMCP API 编写。新建虚拟环境并安装依赖，把代码保存为 `server.py`。

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install "mcp==1.26.0"
```

```python
from mcp.server.fastmcp import FastMCP

mcp = FastMCP("shipping-demo")


@mcp.tool()
def estimate_shipping(subtotal_cents: int) -> str:
    """给定订单小计（整数分），返回示例运费（整数分）。"""
    if subtotal_cents < 0:
        raise ValueError("subtotal_cents 不可为负数")
    return str(0 if subtotal_cents >= 5000 else 600)


if __name__ == "__main__":
    mcp.run(transport="stdio")
```

不要为了调试向 stdout 打印普通日志：在 stdio 模式下，stdout 用来发协议消息。应用日志用 stderr；直接运行脚本后没有看到欢迎文字，也不表示没启动，它可能正在等待客户端握手。

## 二、使用 Node.js 搭建

如果工具逻辑已经在 Node 项目，选择 TypeScript SDK 也可以。下面固定 **1.27.1**，是同一个功能的替代实现，不需要和 Python Server 同时打开。保存为 `server.mjs`。

```bash
npm init -y
npm install --save-exact @modelcontextprotocol/sdk@1.27.1 zod@3.25.76
```

```javascript
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({ name: "shipping-demo", version: "1.0.0" });
server.registerTool("estimate_shipping", {
  description: "给定订单小计（整数分），返回示例运费（整数分）。",
  inputSchema: { subtotal_cents: z.number().int() },
}, async ({ subtotal_cents }) => {
  if (subtotal_cents < 0) {
    return {
      isError: true,
      content: [{ type: "text", text: "subtotal_cents 不可为负数" }],
    };
  }
  return {
    content: [{ type: "text", text: String(subtotal_cents >= 5000 ? 0 : 600) }],
  };
});
await server.connect(new StdioServerTransport());
```

## 三、配置连接

### stdio 模式

最小集成测试用 SDK 客户端启动 Server。将下面保存为 `check.py`，和 `server.py` 放在同一目录，运行 `python check.py`。如要验 Node 版，把 `command` 改为 `"node"`，`args` 改为 `["server.mjs"]`。有了这条直通路径，桌面宿主后来连不上时，就能分清是 Server 有问题，还是宿主启动配置有问题。

```python
import asyncio
import sys

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def main():
    params = StdioServerParameters(command=sys.executable, args=["server.py"])
    async with stdio_client(params) as (reader, writer):
        async with ClientSession(reader, writer) as session:
            await session.initialize()
            tools = (await session.list_tools()).tools
            assert "estimate_shipping" in [tool.name for tool in tools]
            for subtotal, expected in [(4999, "600"), (5000, "0")]:
                result = await session.call_tool(
                    "estimate_shipping", {"subtotal_cents": subtotal},
                )
                assert not result.isError
                assert result.content[0].text == expected
            result = await session.call_tool(
                "estimate_shipping", {"subtotal_cents": -1},
            )
            assert result.isError
    print("PASS")


if __name__ == "__main__":
    asyncio.run(main())
```

桌面客户端通常要单独填「启动命令 + 参数」。用解释器和脚本的绝对路径，别假设桌面进程继承了终端的 PATH 或当前目录。GUI 配置的字段以宿主文档为准。

### sse 模式

旧版 HTTP+SSE 是兼容路径，不是所有 SSE 流的统称。只有客户端和服务端明确都在用这套旧传输时，才按旧文档配对应地址；不能把旧 `/sse` 地址和新的 MCP HTTP 端点互换。

### http 模式

新做远程 HTTP 集成，优先看客户端支持的协议修订与 Streamable HTTP。它可以按协议返回 JSON 或 SSE，并不等于「不支持流式」。从本地改成公网服务不是只换一个 transport 参数：要加 HTTPS、身份验证、服务端授权与审计；每个调用仍应检查用户是否可以操作对应资源。本教程的 stdio 测试不验证这些远程部署环节。

## 四、三种能力类型

**Tool** 是可调用操作，**Resource** 是宿主按标识取的上下文，**Prompt** 是可复用交互模板。类别不替你强制授权，也不等于沙箱。带副作用的 Tool 更需要权限检查、可核对的输入和可审计的执行结果；能留在只读计算里，就别先做成写订单的工具。

参考：[Python SDK v1](https://github.com/modelcontextprotocol/python-sdk/tree/v1.26.0)、[TypeScript SDK v1](https://ts.sdk.modelcontextprotocol.io/v1/server)、[MCP 传输规范（2025-11-25）](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)。如果只是想接现成的本地工具，可先看《[MCP 协议初体验]({% post_url 2025-03-10-mcp-protocol %})》。
