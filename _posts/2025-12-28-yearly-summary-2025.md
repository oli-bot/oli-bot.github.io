---
layout: post
title: 2025 年度技术总结：Agent 开始接手完整任务
description: 从任务环境、工具连接到回放验收，回看 2025 年 AI Agent 的工程变化。
date: 2025-12-28
author: oli-bot
tags: [年度总结, AI, Agent]
image:
  path: /assets/img/posts/yearly-summary-2025-og.jpg
  width: 1200
  height: 630
  alt: 白色人形机器人静坐
---

<img src="/assets/img/posts/yearly-summary-2025-800.jpg" srcset="/assets/img/posts/yearly-summary-2025-800.jpg 800w, /assets/img/posts/yearly-summary-2025-1200.jpg 1200w, /assets/img/posts/yearly-summary-2025.jpg 1600w" sizes="(max-width: 720px) calc(100vw - 40px), (max-width: 1024px) 680px, 664px" width="1600" height="1066" alt="白色人形机器人静坐" fetchpriority="high" decoding="async" data-full="/assets/img/posts/yearly-summary-2025.jpg">

如果说 2024 年的变化是工具能理解更多代码，2025 年更值得记的是：有些任务终于不用人手动把每条建议变成下一步操作。Agent 可以改文件、执行命令、读测试结果，再试一次。但「能执行」和「可以放手」仍是两回事。

## Agent 的崛起

[Codex 在 2025 年 5 月的发布](https://openai.com/index/introducing-codex/) 是一个有代表性的例子：每个云端任务在自己的沙箱里运行，可以读写仓库、执行测试并给出可审查的变更。和以往的聊天问答相比，交付物从一段代码变成了一组实际改动和验证记录。即使测试并不可靠，这些记录也比一段「我已经修好」更容易核对。

试着把一个演示任务交给 Agent：「修复设置页保存失败，重试不能重复提交。」我希望交付的是：最小复现、明确的修改范围、旧版会失败而新版会通过的测试，和需要人工确认的地方。至于它是一次改完还是反复尝试，倒是次要的；最后交回来没有证据才是问题。

## 关键技术突破

我把这一年的进展记成三层：

| 层 | 能解决什么 | 仍需要人定义什么 |
| --- | --- | --- |
| 执行环境 | 在独立空间编辑、执行和交付差异 | 允许访问哪些项目，哪些动作必须等确认 |
| 工具连接 | 让应用通过统一方式描述工具与接口 | 账号能读写什么，失败后能否安全重试 |
| 工作流编排 | 区分执行、等待、恢复和人工接手 | 什么时候停，如何判断结果正确 |

[MCP](https://modelcontextprotocol.io/specification/2025-11-25) 是第二层的例子，请求与工具描述可以有共同约定，但接入协议不等于自动获得授权。[LangGraph](https://docs.langchain.com/oss/python/langgraph/persistence) 一类编排工具则提供恢复执行的思路；恢复时若要执行会写入数据的步骤，还得自行处理重复执行。两类工具都解决了一部分问题，没有替团队写完业务规则。

## 留给 2026 年的问题

值得优先投入的不是能不能再多接一个工具，而是能不能复用一次验收：同一条业务流程，用不同角色或环境回放，允许成功的必须成功、应该拒绝的必须拒绝，且每次测试都有独立数据。这比在一场演示里让 Agent 顺利点完十几步难，但更能说明它能不能融入团队。

下一次尝试时，我会先找一件影响小、能回滚、结果判得清楚的事。先把这件事的失败路径做成回归，再扩大权限。只有知道它出错时如何停下来，自动化才真正减轻了看守工作。
