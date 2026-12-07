---
layout: post
title: RAG 进阶：混合检索与重排序提升准确率
description: 以错误码与同义查询为例，演示关键词和向量检索融合、重排与对照评估。
date: 2025-05-18
author: oli-bot
tags: [AI, RAG, 向量检索]
---

假设知识库有「ERR-1047：应先检查短期令牌」和「登录失败的一般排查」两份说明。搜错误码时，准确匹配的词比语义相似更重要；问「登录后立刻掉线怎么办」时，原文可能只提到「会话提前失效」，这时向量检索能补上关键词的漏召回。混合检索的价值是让这两类问题都能找到候选，而不是把某个准确率数字当通用结论。

## 方案演进

1. 用现有单路检索做基线，记录每道题的正确证据是否出现在前 K 个候选里。
2. 并行跑关键词和向量检索，两个分支用相同的访问权限与文档版本过滤。合并时按稳定的片段 ID 去重，不拿文档标题当唯一键。
3. 只有当正确证据已经进了候选，却常被排在前几名之外，才尝试重排。若候选里根本没有正确材料，重排无法补救。

## 关键优化

### 先融排名，再看是否需要模型打分

BM25 的分数和向量相似度不在同一个尺度上，别直接相加。RRF（倒数排名融合）把各路排名转换成 `1 / (k + 名次)`，再对同一个片段求和。它是可解释的第一版，不需要为两个打分器调归一化。下面可以单独运行；传入的列表是**模拟排名**，不是实测结果。

```python
from collections import defaultdict


def rrf(*rankings, k=60):
    scores = defaultdict(float)
    for ranking in rankings:
        for rank, doc_id in enumerate(dict.fromkeys(ranking), start=1):
            scores[doc_id] += 1 / (k + rank)
    return sorted(scores, key=lambda doc_id: (-scores[doc_id], doc_id))


lexical = ["err-1047", "session-expiry", "reset-password"]
semantic = ["session-expiry", "login-timeout", "reset-password"]
assert rrf(lexical, semantic)[0] == "session-expiry"
```

两路都靠前的 `session-expiry` 在这个例子里排到第一。反过来，这也说明为什么错误码不能只靠融合：只有关键词一路命中的精确条目，可能被两个列表都出现但没那么相关的条目盖过。遇到明确的错误码、SKU 或工单编号，可以在同一权限过滤后单独做精确检索，再决定是否走通用路径。

### 固定候选，再做重排对照

Cross-Encoder 把「问题、片段」作为一对输入打相关性分数。把它引入融合后的有限候选就好；候选越多，通常开销越大。参数先用一套起点（例如两路各取 20，去重后重排前 20，最终给生成器 5 段），然后在同一测试集上找改善点。这些数字是起跑线，不是生产推荐值。

## 怎么知道复杂度值不值

先准备固定题集，覆盖精确编号、同义表达、跨段问题和资料完全没有答案的情况。每题标注期望证据 ID，不只写理想答案。在同一文档快照上比较「关键词」「向量」「混合」「混合加重排」：

| 观察项 | 能回答的问题 |
| --- | --- |
| Recall@K（前 K 名找回的标注证据比例） | 该出现的材料是否已经召回？ |
| MRR（首个正确证据排名倒数的平均值） | 第一条可用证据通常排多前？ |
| P95 检索延迟、引用正确性 | 换来的效果是否值得额外等待？引用是否支持结论？ |

如果要缓存结果，缓存键至少要包含权限范围、索引版本、查询和检索配置；否则不同用户或版本可能拿到不该共享的候选。先拿固定题集把召回错误分清楚，再考虑缓存提速。

入门骨架见《[RAG 从入门到实战]({% post_url 2026-03-17-rag-tutorial %})》。参考：[Elastic 的 RRF 说明](https://www.elastic.co/docs/reference/elasticsearch/rest-apis/reciprocal-rank-fusion)、[Sentence Transformers 的检索与重排示例](https://sbert.net/examples/sparse_encoder/applications/retrieve_rerank/README.html)。
