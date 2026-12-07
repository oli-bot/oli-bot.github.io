---
layout: post
title: 可观测性落地：让系统透明化
description: 从日志、指标、链路追踪三大支柱出发，讲解可观测性的落地实践。
date: 2025-02-08
author: oli-bot
tags: [可观测性, 监控, 运维]
---

假设一次发版后，`POST /orders` 的 p95 从正常区间突然抬高，但错误率没怎么变。此时搜索所有 ERROR 通常没用，因为请求大部分最终成功了。更有用的顺序是：**指标定范围，追踪分解耗时，日志给出那次请求的细节**。下面是一套假设的订单服务排查流程，不是生产结果。

## 三大支柱

### 日志

日志要能回答「这个具体请求在什么地方发生了什么」。入口可以记录路由模板、结果、耗时和追踪 ID；库存调用失败时再记录有限的错误类别与尝试次数。示例：

```json
{"service":"checkout","route":"/orders","trace_id":"4bf92f3577b34da6a3ce929d0e0e4736","event":"inventory_retry","attempt":2,"reason":"timeout"}
```

不要把整份订单、支付信息或鉴权头写进去。追踪 ID 是关联键，而不是度量维度；放日志字段中，用于查单次请求。预期内的业务拒绝与系统异常分开记录，不为每条 ERROR 单独发告警。

### 指标

先看每秒请求数、失败率和响应耗时分布，按服务、路由模板、结果类别区分。不要按原始 URL、订单 ID 或用户 ID 加指标标签，否则每个新值都可能成为额外时间序列。以下查询假设系统已输出经典直方图 `http_request_duration_seconds_bucket`，并且带了 `route` 和 `service` 标签：

```promql
histogram_quantile(0.95,
  sum by (le) (
    rate(http_request_duration_seconds_bucket{service="checkout",route="/orders"}[5m])
  )
)
```

它估计的是窗口内该路由的 p95，单位是秒。多个实例先按桶聚合再算分位数，别平均每个实例的 p95。告警还要带上窗口和流量门槛：一分钟只有几次请求时，单个慢样本的解释和高流量下的持续退化不同。

### 链路追踪

在慢请求里选一条 Trace，看入口、库存调用和数据库各花了多久。比如入口耗时较长，但数据库 Span 都短，库存 Span 出现两次，则先沿着 Trace ID 找重试日志，确认是连接超时还是业务返回触发了重试。并行 Span 可能重叠，不能把所有子 Span 相加当成请求总耗时。

跨服务要传播同一份上下文，异步边界也要检查；如果每个服务都生成自己的根 Trace，就不能靠界面把它们自动连起来。入口随机采样没留住的 Trace，后面不能事后补回。若确实需要优先保留错误和慢请求，可评估收集端尾采样，并预算缓冲、容量和跨实例按 Trace 聚合的成本。

## 最佳实践

1. 在测试环境给下游加可控延迟，确认 **路由指标变化 → 慢 Trace → 对应日志** 能连起来。
2. 分开验证一个会失败的请求和一个只是慢的请求，确保告警、日志等级和查询各自有用。
3. 验证恢复后告警能自动关闭。看板或告警没数据时，不要把空白误当成健康。

框架埋点先解决「记录什么」，采集与查询分层见[从零搭建可观测性平台]({% post_url 2025-07-28-observability-stack %})。参考：[Prometheus 直方图](https://prometheus.io/docs/practices/histograms/) · [OpenTelemetry 采样](https://opentelemetry.io/docs/concepts/sampling/)
