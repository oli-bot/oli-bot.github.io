---
layout: post
title: 性能测试实战：从 k6 到 Grafana
description: 使用 k6 进行压测并结合 Grafana 可视化的性能测试实战流程。
date: 2025-06-20
author: oli-bot
tags: [性能测试, k6, DevOps]
image:
  path: /assets/img/posts/performance-testing-og.jpg
  width: 1200
  height: 630
  alt: 汽车仪表盘特写
---

<img src="/assets/img/posts/performance-testing-800.jpg" srcset="/assets/img/posts/performance-testing-800.jpg 800w, /assets/img/posts/performance-testing-1200.jpg 1200w, /assets/img/posts/performance-testing.jpg 1600w" sizes="(max-width: 720px) calc(100vw - 40px), (max-width: 1024px) 680px, 664px" width="1600" height="1067" alt="汽车仪表盘特写" fetchpriority="high" decoding="async" data-full="/assets/img/posts/performance-testing.jpg">

压测不要从「开 500 个并发看看」开始。先写一个可以回答的问题：**在隔离的测试环境中，当列表接口每秒收到 20 次请求，能否稳定把 p95 保持在 300ms 内？** 这些数字只是示例门槛，实际应来自产品目标和流量形态。先选只读接口与固定数据集，避免把短信、支付或第三方依赖一起压到。

## k6 脚本

固定虚拟用户更像一群用户等结果再继续操作；当响应变慢，发出的请求也会变少。这里要模拟固定到达率，所以选择 `constant-arrival-rate`，每次迭代只发一次请求、不加 `sleep`。

```javascript
import http from 'k6/http';
import { check } from 'k6';

const baseUrl = __ENV.BASE_URL;
if (!baseUrl) throw new Error('请明确设置测试环境 BASE_URL');

export const options = {
  scenarios: {
    reads: {
      executor: 'constant-arrival-rate',
      rate: 20,
      timeUnit: '1s',
      duration: '2m',
      preAllocatedVUs: 20,
      maxVUs: 40,
    },
  },
  thresholds: {
    'http_req_duration{name:list_users}': ['p(95)<300'],
    'http_req_failed{name:list_users}': ['rate<0.01'],
    checks: ['rate>0.99'],
    dropped_iterations: ['count==0'],
  },
};

export default function () {
  const res = http.get(`${baseUrl}/users?size=20`, {
    tags: { name: 'list_users' },
    timeout: '2s',
  });
  check(res, { 'status is exactly 200': (r) => r.status === 200 });
}
```

`check` 记录结果，**阈值**才决定失败退出。确认接口契约后，可再检查返回列表与分页字段。若 `dropped_iterations` 增加，说明目标迭代没有全部启动；可能是压测机吃满，也可能是响应变慢导致虚拟用户被占用。不要仅凭有效请求的 p95 宣布达标。

## 运行测试

```bash
BASE_URL=http://127.0.0.1:8080 k6 run users.js
```

先降到低负载做冒烟，确认数据和路径正确，再按固定参数测稳定区间。记录目标应用的提交版本、副本数、限额、数据量、缓存状态和压测机规格；一次只改一个条件，才能解释前后差异。要比较冷缓存，用单独用例，不要把预热混进稳定区间的结论。

## Grafana Dashboard

先确保 k6 指标和被测服务的指标都能在同一时间轴上查看。若要实时看图，k6 可以按[官方 Remote Write 配置](https://grafana.com/docs/k6/latest/results-output/real-time/prometheus-remote-write/)写入测试用 Prometheus 端点，再从 Grafana 查。服务端 CPU、连接池、GC 等不是 k6 自动生成的，要由服务自己的监控提供。至少并排看：实际请求速率、p95、错误率、丢弃迭代，以及服务资源曲线。

## 常见问题定位

- p95 升高、错误率不涨：先查连接池等待或慢调用，再判断是哪段尾延迟变长。
- 错误率上升：区分限流响应、超时和服务错误，先看状态与时间点，再归因。
- 实际到达率没达到目标：先看丢弃迭代及压测机资源，不能拿目标速率当成已达到的结果。

一份可复查的结论应写出**达到的负载、通过的阈值、出现的异常和下一条验证**。参考：[固定到达率执行器](https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/constant-arrival-rate/) · [k6 阈值](https://grafana.com/docs/k6/latest/using-k6/thresholds/)
