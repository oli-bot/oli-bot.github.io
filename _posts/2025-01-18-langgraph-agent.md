---
layout: post
title: 用 LangGraph 构建多步骤工作流 Agent
description: 用 LangGraph 构建有状态的多步骤 Agent 工作流，覆盖条件分支与循环。
date: 2025-01-18
author: oli-bot
tags: [AI, Agent, LangChain]
---

用 Agent 做知识库问答时，一个常见失败是：第一轮没有找到材料，它便不断换一种问法、重复调用搜索，最后既没答案也没退出。下面用 LangGraph 写一个最小流程：**搜索最多两次，有证据才回答，没证据就转人工**。这里的目标不是让模型更聪明，而是让停止条件可以测试。

## 为什么需要 LangGraph

如果程序总是先查库再返回，一个普通函数就够了。图适用于下一步会因结果改变的场景：查到了就进入回答；没查到可以用另一组词再试一次；耗尽预算后不必把同一个失败留给模型判断。

我会把「哪些节点可到达」「什么时候结束」写成代码，模型只负责适合它的工作，例如改写搜索词。重试次数、调用权限、写入审批这些硬约束，不交给提示词兜底。

## 基础概念

- **State** 保存能影响后续决策的事实，例如已经尝试几次、证据是什么。只存必要字段，不把每次完整工具响应都塞回模型。
- **Node** 处理一件事，并返回它修改的字段。把搜索与最终回答分开，测试时就能替换搜索。
- **Edge** 决定下一个节点；条件边根据当前状态选择路径。下面用 `START` 做入口、`END` 明确结束。

## 两次搜索，三个可验收结果

安装 `python -m pip install "langgraph==1.0.10"`，把下面保存为 `workflow.py`，执行 `python workflow.py`。搜索用固定数据代替，所以无需模型密钥，检查的是分支和退出逻辑。

```python
from typing import TypedDict

from langgraph.graph import END, START, StateGraph


class State(TypedDict):
    hits: list[str]
    attempts: int
    evidence: str
    answer: str


def search(state: State):
    i = state["attempts"]
    hits = state["hits"]
    return {
        "attempts": i + 1,
        "evidence": hits[i] if i < len(hits) else "",
    }


def route(state: State):
    if state["evidence"]:
        return "answer"
    return "search" if state["attempts"] < 2 else "handoff"


graph = StateGraph(State)
graph.add_node("search", search)
graph.add_node("answer", lambda s: {"answer": s["evidence"]})
graph.add_node("handoff", lambda _: {"answer": "证据不足，转人工"})
graph.add_edge(START, "search")
graph.add_conditional_edges(
    "search", route,
    {"search": "search", "answer": "answer", "handoff": "handoff"},
)
graph.add_edge("answer", END)
graph.add_edge("handoff", END)
app = graph.compile()

for hits, attempts, answer in [
    (["命中"], 1, "命中"),
    (["", "补查命中"], 2, "补查命中"),
    ([], 2, "证据不足，转人工"),
]:
    result = app.invoke({
        "hits": hits, "attempts": 0, "evidence": "", "answer": "",
    })
    assert (result["attempts"], result["answer"]) == (attempts, answer)
print("PASS")
```

## 接真实工具之前检查什么

第二次查询应有明确变化，例如改用产品编号或扩大同一权限范围内的关键词，不能只把原调用重放一次。对网络超时和「查询成功但无结果」分开记录；前者可能适合短暂重试，后者更适合换查法或直接退出。真实系统还要给单次请求加超时，因为图的步数限制拦不住一个迟迟不返回的调用。

如果之后加入发送通知、写数据库这类节点，先定义幂等键，再考虑从检查点恢复。恢复执行不等于撤消已经发生的副作用。每次运行记录节点名称、尝试次数和退出原因；先让失败可见，再考虑让图自动补救。

参考：[LangGraph Graph API](https://docs.langchain.com/oss/python/langgraph/graph-api)、[图执行步数限制](https://docs.langchain.com/oss/python/langgraph/errors/GRAPH_RECURSION_LIMIT)。
