---
layout: post
title: 微服务熔断器实战：从 Resilience4j 到 Sentinel
description: 从 Resilience4j 到 Sentinel，讲解微服务熔断器的原理、配置与落地实践。
date: 2024-08-25
author: oli-bot
tags: [微服务, 熔断器, 架构]
---

在一个假设的商品页里，库存是主信息，推荐列表只是补充。推荐服务超时的时候，没必要让整张页面都跟着等。这是适合演示熔断的场景；如果下游换成订单扣款，不能把「返回成功」当作兜底，特别是超时后写入是否已经生效还不知道。

## 为什么需要熔断

超时限制一次调用最多等多久；并发隔离限制故障占用多少资源；熔断检测一段时间内的失败或慢调用，在故障持续后直接拒绝新调用。三者不是一回事。只有熔断而不设调用超时，第一批请求仍可能占住连接或线程；无脑叠加重试，则可能让已过载的下游收到更多请求。

常见状态是 **Closed** 正常放行、**Open** 快速拒绝、**Half-open** 放行少量探测。熔断器不保证下游恢复；探测失败时应该重新阻断。监控上，把「实际下游调用出错」和「请求被熔断规则拒绝」分开统计。

## Resilience4j 实战

下面只展示保护包装。假设 `client` 的推荐请求已配置短超时，并把连接失败、超时和需要记入的服务端错误转换为 `DownstreamUnavailable` 运行时异常；普通业务拒绝不要归到这类。配置数字是示例：

```java
var config = CircuitBreakerConfig.custom()
    .slidingWindowType(CircuitBreakerConfig.SlidingWindowType.COUNT_BASED)
    .slidingWindowSize(20)
    .minimumNumberOfCalls(10)
    .failureRateThreshold(50)
    .waitDurationInOpenState(Duration.ofSeconds(15))
    .permittedNumberOfCallsInHalfOpenState(3)
    .recordExceptions(DownstreamUnavailable.class)
    .build();
var breaker = CircuitBreaker.of("recommendations", config);

// breaker 在同一实例内复用，不要每个请求重新创建。
var call = CircuitBreaker.decorateSupplier(
    breaker, () -> client.fetchRecommendations(productId));
try {
    return call.get();
} catch (CallNotPermittedException | DownstreamUnavailable e) {
    return List.of(); // 省掉推荐模块，不伪造库存或交易结果。
}
```

没有至少 10 次已记录调用不会判断失败率。这里没有另设忽略条件，未命中异常列表的异常会被视为成功；如果业务拒绝不该进入分母，应显式配置忽略。低流量资源不要照搬窗口与门槛；如果你的问题是持续变慢而不是直接失败，再评估慢调用比例。为熔断和普通下游不可用分别打点，即使它们返回相同兜底。

## Sentinel 实战

Sentinel 要用 `DegradeRule` 实现这里的熔断；`FlowRule` 属于流控，不是按失败率开关。用 Java Sentinel 1.8 系列的异常比例规则，示例配置为：

```java
var rule = new DegradeRule("recommendations");
rule.setGrade(CircuitBreakerStrategy.ERROR_RATIO.getType());
rule.setCount(0.5);
rule.setMinRequestAmount(10);
rule.setStatIntervalMs(10_000);
rule.setTimeWindow(15);
DegradeRuleManager.loadRules(List.of(rule));
```

`statIntervalMs` 是统计窗口，`timeWindow` 是熔断时长（秒）。实际调用用同名资源；用 `SphU.entry` 手动接入时，仅对确认为下游故障的业务异常调用 `Tracer.traceEntry(ex, entry)`，并按规范退出资源。不要把 `BlockException` 当成实际下游失败重复记录；如果用了框架集成，先核对它已经记录了哪些异常。

## 对比

选型先看团队的接入框架、规则如何下发、如何观测状态迁移。配置并不等价：上面 Resilience4j 是按调用次数维护滑动窗口，Sentinel 示例按时间统计；即使百分比相同，触发点也可能不同。

验收时在测试环境用下游桩模拟成功、持续超时和恢复：小样本不误开，故障达到阈值后下游调用数下降，未影响商品主信息；恢复后探测先放少量流量，探测失败还能重新打开。别只断言页面没报错，也要断言真正减少了下游调用。

参考：[Resilience4j CircuitBreaker](https://resilience4j.readme.io/docs/circuitbreaker) · [Sentinel 资源与规则 API](https://sentinelguard.io/zh-cn/docs/basic-api-resource-rule.html)
