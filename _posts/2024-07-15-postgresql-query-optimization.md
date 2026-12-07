---
layout: post
title: PostgreSQL 查询优化：从执行计划到订单报表预聚合
description: 以订单报表为例，区分合理的顺序扫描、统计信息误差与需要预计算的聚合。
date: 2024-07-15
author: oli-bot
tags: [PostgreSQL, 数据库优化, 后端]
---

订单页说「报表变慢」，容易让人先加索引。可同一条报表查一天和查半年，瓶颈可能完全不同。下面用一个演示查询把两件事拆开：数据库有没有多读数据，以及这份报表本来就需要读多少数据。示例不代表生产实测。

## 问题背景

假设 `orders` 有状态 `status`、金额 `amount` 和以 UTC 解释的 `timestamp without time zone` 字段 `created_at`。产品需要按状态汇总指定区间。使用左闭右开区间，相邻日期不会重复计算；若实际列是 `timestamptz` 或按业务时区结算，先确认日界线，再转换为对应的时间边界。

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT status, count(*) AS order_count, sum(amount) AS total_amount
FROM orders
WHERE created_at >= TIMESTAMP '2024-07-01 00:00:00'
  AND created_at <  TIMESTAMP '2024-07-15 00:00:00'
GROUP BY status;
```

## 排查过程

### 1. EXPLAIN ANALYZE

`ANALYZE` 会真正执行查询，重查询优先在测试环境或读副本上重放。先看扫描节点的估算行数、实际行数与循环次数，再看缓冲区的命中与读取。如果目标区间覆盖了表的大半，顺序扫描可能比走索引再访问大量表页更合适；如果实际只命中少数行却扫了整表，就值得细查。不要仅据节点名称判错。[PostgreSQL：读执行计划](https://www.postgresql.org/docs/17/using-explain.html)

### 2. 检查索引

先跑 `SELECT indexname,indexdef FROM pg_indexes WHERE schemaname='public' AND tablename='orders';`，确认时间列有没有索引。只有查短窗口、实际命中较少，才值得把时间索引作为第一组对照。每次只改一个变量，别同时换索引、日期和负载。

### 3. ANALYZE 更新统计信息

如果刚导入大批数据，且扫描节点估算与实际长期偏离，可在测试库用 `ANALYZE orders;` 再跑同一查询。估算改善也不等于延迟下降；计划不变时，考虑数据偏斜、行宽与筛选范围，不要反复分析碰碰运气。

## 优化方案

### 1. 创建复合索引

如果接口新增 `status = 'paid'`，再对照测试 `(status, created_at)`：固定状态后按时间定位区间。原查询只有时间谓词，`GROUP BY status` 不能替代状态过滤；不能从加索引直接推导会更快。评估计划时一并看索引体积、写入延迟和维护成本。

### 2. 部分索引

如果业务明确只统计未取消的订单，可用部分索引，但查询也要体现该条件。否则少掉的数据不是优化，而是更改口径。参数化查询不一定能证明其谓词包含索引条件，比较时用实际的应用调用方式。[PostgreSQL：部分索引](https://www.postgresql.org/docs/17/indexes-partial.html)

### 3. 物化视图

如果频繁查相同粒度、又能容忍刷新延迟，把扫描代价转到刷新阶段。以下方案只适合整日窗口；任意时分区间不能直接用整日汇总替代。

```sql
CREATE MATERIALIZED VIEW order_daily_stats AS
SELECT created_at::date AS stat_date, status,
       count(*) AS order_count, sum(amount) AS total_amount
FROM orders
GROUP BY created_at::date, status;

CREATE UNIQUE INDEX order_daily_stats_day_status
    ON order_daily_stats(stat_date, status);

-- 首次填充后，可测试该刷新方式的用时与资源占用
REFRESH MATERIALIZED VIEW CONCURRENTLY order_daily_stats;
```

## 最终效果

不要把一次查询的数字当结论。用同样的数据快照、参数和并发，分别跑短窗口和长窗口；记录延迟分位数、扫描行数、读块数，并核对每个状态的数量与金额是否一致。物化视图另记上次刷新时间、刷新耗时以及迟到订单如何体现在下一次刷新里。

## 经验总结

短窗口慢，先查访问路径；长窗口慢，先看是否值得重复计算。预聚合换来的是读延迟更低的可能性，代价是刷新和新鲜度。对写放大没预算、报表访问也不频繁的服务，多建一个索引未必比保留原状划算。
