---
layout: post
title: 从零搭建可观测性平台：先跑通指标和日志
description: 用 Prometheus、Loki、Alloy 和 Grafana 建立最小采集链路，并逐段验证数据与告警。
date: 2025-07-28
author: oli-bot
tags: [可观测性, Prometheus, Grafana]
image:
  path: /assets/img/posts/observability-stack-og.jpg
  width: 1200
  height: 630
  alt: 数据中心服务器散热单元
---

<img src="/assets/img/posts/observability-stack-800.jpg" srcset="/assets/img/posts/observability-stack-800.jpg 800w, /assets/img/posts/observability-stack-1200.jpg 1200w, /assets/img/posts/observability-stack.jpg 1600w" sizes="(max-width: 720px) calc(100vw - 40px), (max-width: 1024px) 680px, 664px" width="1600" height="1067" alt="数据中心服务器散热单元" fetchpriority="high" decoding="async" data-full="/assets/img/posts/observability-stack.jpg">

从零搭平台时，先别急着导入十几张看板。更好的第一步是拿一个测试服务证明三件事：**Prometheus 抓得到它，Loki 查得到它的一条日志，Grafana 能把两者放在同一个时间范围里看**。这是本地单机演示路线，不是生产拓扑。

## 架构

```text
Prometheus → 抓取应用 /metrics
应用 stdout → Alloy 采集 → Loki
Grafana → 查询 Prometheus 和 Loki
Prometheus 告警规则 → Alertmanager → 通知渠道（可选）
```

Grafana 不负责保存这些原始数据；关闭 Grafana 并不意味着指标和日志停止采集。这个最小栈也不存 Trace。如果要从日志跳到真正的调用链，需要再接 Trace 后端，并保证应用传播统一的 Trace ID。

## 关键组件

### 第一步：把一个指标抓进来

先按 [Grafana 官方 Loki 快速开始](https://grafana.com/docs/loki/latest/get-started/quick-start/quick-start/)拉起 Loki、Alloy 和 Grafana，再按 [Prometheus 安装说明](https://prometheus.io/docs/prometheus/latest/installation/)启动 Prometheus。以下是指标侧的最小配置，假设 Prometheus 和示例服务在同一容器网络，`app` 是服务名，应用已暴露 `/metrics`：

```yaml
global:
  scrape_interval: 15s
scrape_configs:
  - job_name: checkout
    static_configs:
      - targets: ["app:8080"]
```

先从 Prometheus 页面查 `up{job="checkout"}`。值为 1 只证明最近抓取成功，不表示业务正确；再调用一次测试接口，观察业务计数是否更新。抓不到时先看 Targets 的错误和容器内 DNS。容器内的 `localhost` 指的是自己，不是旁边的服务。

### 第二步：让一条日志可查询

复用快速开始的 Alloy 链路，确认它实际在采集目标服务，并检查 Loki Explore 的标签浏览器。假设采集端已经将 `service=checkout` 写成标签，应用发了一条包含 `event=smoke_ok` 的 JSON 日志，可用：

```logql
{service="checkout"} | json | event="smoke_ok"
```

先用标签找到流，再加 JSON 解析和字段过滤。查不到时，从应用 stdout、Alloy 到 Loki 逐段查，不用反复调 Grafana 面板。服务名、环境适合做有限取值的标签；请求 ID 留在日志正文或结构化元数据，不做索引标签。

### 第三步：让图和告警有出口

在 Grafana 配两条数据源，使用 **Grafana 进程能访问** 的地址，再在 Explore 验证查询。把同一窗口的请求速率、失败和日志排在一起。若由 Prometheus 维护告警规则，让 Alertmanager 负责分组、路由和通知；不要同时配置一份等价的 Grafana 告警再发到同一个群。

停掉测试服务，验证抓取失败、告警触发、通知可送达；恢复服务，再检查告警结束。上线前另评估持久卷、保留期、鉴权、访问范围、容量和备份，别直接暴露演示服务端口。应用应该记录什么，见[可观测性落地]({% post_url 2025-02-08-observability-practice %})。

参考：[Prometheus 配置](https://prometheus.io/docs/prometheus/latest/configuration/configuration/) · [Loki 标签基数](https://grafana.com/docs/loki/latest/get-started/labels/cardinality/)
