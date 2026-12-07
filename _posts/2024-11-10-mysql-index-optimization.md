---
layout: post
title: MySQL 索引优化：如何验证三种常见的慢查询
description: 用订单列表演示复合索引、日期范围和参数类型的排查方法，并用执行计划验证取舍。
date: 2024-11-10
author: oli-bot
tags: [MySQL, 索引优化, 数据库]
---

给订单列表加过索引，换个筛选条件又变慢，不一定是索引「失效」。更有用的问法是：MySQL 能用现有索引定位到多窄的一段数据？下面用订单表的演示查询说明。例子以 MySQL 8.4 为参考，不假设固定行数或耗时。

## 踩坑 1：最左前缀

假设订单表整理出常用的三个字段：`customer_id`、`status`、`created_at`，现有索引按这个顺序定义。业务最初查「某个客户的已付款订单」，后来允许查「某个客户最近的所有订单」。

```sql
CREATE INDEX idx_orders_customer_status_time
ON orders(customer_id, status, created_at);

EXPLAIN ANALYZE
SELECT id, created_at
FROM orders
WHERE customer_id = 42 AND status = 'paid'
  AND created_at >= '2024-10-01'
ORDER BY created_at DESC LIMIT 50;

EXPLAIN ANALYZE
SELECT id, created_at
FROM orders
WHERE customer_id = 42 AND created_at >= '2024-10-01'
ORDER BY created_at DESC LIMIT 50;
```

第一条查询固定了前两列，可以利用该前缀缩小时间区间。第二条少了状态，仍可按客户找候选行，所以不能说「完全不走索引」。但不同状态的区间不按全局时间排列，可能需要检查更多行或额外排序。对照执行计划里的索引访问、排序与实际读行数；不是只看有没有 `key`。少数计划还可能用 Skip Scan，不能靠口诀替代现场计划。[MySQL：复合索引](https://dev.mysql.com/doc/refman/8.4/en/multiple-column-indexes.html) · [MySQL：范围优化](https://dev.mysql.com/doc/refman/8.4/en/range-optimization.html)

## 踩坑 2：索引列计算

`YEAR(created_at) = 2024` 先计算每行的年份，通常不能利用普通时间索引直接定位范围。区间条件表达的是同一个意图，又保留了按原值搜索的机会。若日期按用户所在地算，先确定当地年的起止，再换成存储所用时区，避免刚过零点发生漏算。

```sql
WHERE created_at >= '2024-01-01' AND created_at < '2025-01-01'
```

## 踩坑 3：隐式类型转换

电话号码是字符串而不是数值。`phone = 13800138000` 这类数字比较可能触发列到数字的转换，不能像字符串等值一样走索引查找，也可能把不同格式的号码当成同一个值。别只在客户端手敲带引号的 SQL：检查 Java 绑定参数时是不是 `setString`，并测试前导零在输入、存储和查询中的行为。

## 索引选择原则

如果「某个客户的全部订单按时间倒排」成为高频路径，就单独对照 `(customer_id, created_at)`；先在测试库用相同数据分布对比，不要直接把现有索引删掉。针对大客户和小客户分别记录读行数、排序、实际延迟；再观察写入延迟、索引空间和原来按状态查询是否变慢。`EXPLAIN ANALYZE` 会运行语句，昂贵查询先在安全环境测。

最有价值的证据不是「从全表扫描变成索引」，而是同一批典型参数下，列表按原口径返回，读取成本变低，且新增索引没有把写入拖到目标之外。
