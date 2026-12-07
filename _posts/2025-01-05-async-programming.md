---
layout: post
title: Java 异步编程演进：从 Callback 到 Virtual Thread
description: 区分回调、CompletableFuture 和 Java 21 虚拟线程，用接口聚合示例说明依赖、超时与并发上限。
date: 2025-01-05
author: oli-bot
tags: [Java, 异步编程, Virtual Thread]
---

假设订单详情页要查询用户和订单。订单列表必须拿到用户信息才知道查询哪个账号，而两路彼此无关的资料才可以并行拉取。选回调、`CompletableFuture` 或虚拟线程之前，先画出依赖图：**异步是如何等待结果，并发是同时处理多少工作；它们不会改变业务上的先后关系。**

## 演进历程

### V1: Callback 地狱

若旧 SDK 只能传入回调，头两层很好写；再加入超时、错误与取消，往往就得在多层回调里重复传递状态。尤其是网络异常和回调迟到同时发生时，最终响应必须只完成一次。可以把回调版 SDK 封装成一个返回 `CompletableFuture` 的边界方法，在那里集中处理异常，不需要立刻重写全部调用方。

### V2: CompletableFuture

假设两个客户端已提供返回 Future 的异步方法，下面只表达业务依赖，不负责线程池或 I/O 超时。

```java
CompletableFuture<Detail> loadDetail(long userId) {
    return userClient.fetchAsync(userId).thenCompose(user ->
        orderClient.listAsync(user.accountId()).thenApply(orders ->
            new Detail(user, orders)
        )
    );
}
```

`thenCompose` 展平另一个异步结果；对上个结果做同步转换用 `thenApply`。两项真正独立的操作可以先各自启动再用 `thenCombine` 汇合。把旧阻塞客户端包进 `supplyAsync` 并不会让 I/O 变成非阻塞；不显式指定执行器的常规异步阶段通常进入公共池，不宜把大量阻塞 I/O 随手塞进去。等待方超时也不代表底层 HTTP 或 JDBC 已停止，真正的请求期限应配在客户端。

### V3: Virtual Thread

如果客户端是同步式的，Java 21 可以让每个请求在一个虚拟线程里按直线代码执行。下面假设执行器在应用启动时创建、应用停止时关闭，不是每个 HTTP 请求创建一个。

```java
private final ExecutorService requests =
    Executors.newVirtualThreadPerTaskExecutor();

Future<Detail> submitDetail(long userId) {
    return requests.submit(() -> {
        User user = userClient.fetch(userId);
        var orders = orderClient.list(user.accountId());
        return new Detail(user, orders);
    });
}
```

这里的两个 I/O 仍然串行；变化的是等待期间虚拟线程通常不会一直占着一个系统线程。原来仅为限制下游并发而建的固定线程池，切换后要改成显式的并发预算，例如信号量或既有数据库连接池。先定义等不到许可多久算失败，再在 `finally` 释放许可。下游只允许几十个连接时，启动更多虚拟线程并不能替它扩容。

## 性能对比

不要拿虚拟线程当单次请求的加速器。用相同 Java 版本、数据、客户端超时和下游连接池，分别跑低并发、饱和点、慢下游三组负载；对比吞吐量、P95/P99、超时比例和等待连接的时间。另用一个计算密集的请求对照，观察瓶颈是否只是转移到了 CPU。还应覆盖客户端取消、依赖超时、下游恢复三条路径，核对连接数能否回到基线。

如果 SDK 已有成熟的异步接口，编排依赖经常用 Future 就够；如果团队维护的是阻塞式 JDBC/HTTP 代码，虚拟线程更值得先试。两种做法可以共存，不必为了看起来统一做全量迁移。

参考：[Oracle Java 21 虚拟线程指南](https://docs.oracle.com/en/java/javase/21/core/virtual-threads.html)与 [CompletableFuture API](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/CompletableFuture.html)。
