---
layout: post
title: DDD 实践：如何划分领域边界
description: 用订单、商品和支付的示例，区分限界上下文、服务部署边界与聚合的一致性边界。
date: 2024-10-28
author: oli-bot
tags: [DDD, 架构设计, 微服务]
---

假设电商要加一个活动：「付款成功后，商品改名或改价，历史订单仍显示成交时的标题和金额。」如果订单页面直接从商品表读取当前值，这条规则会在一次普通改价时被打破。DDD 的价值不在多建几层目录，而在先问清楚：**谁拥有哪个事实，谁有权改变它？**

## 限界上下文

先围绕同一条业务链写出命令和已经发生的事实：发布商品、提交订单、确认支付。其中「商品」在不同上下文有不同含义：

| 上下文 | 要负责的规则 | 暴露给外部的事实 |
|---|---|---|
| 商品 | 哪些 SKU 可售，展示信息如何修改 | 当前目录数据及其版本 |
| 订单 | 买家确认了什么商品，成交金额、订单状态如何变化 | 订单编号、商品和金额快照、订单状态 |
| 支付 | 支付请求、支付渠道流水、结果核对和退款 | 某笔支付是否确认，以及对应订单和金额 |

快照不意味着每个字段都要复制：订单复制为历史凭证所需的成交信息，不接管商品上下架。支付可以记录订单编号，但不直接修改订单表。明确负责人和契约后，先在同一进程内做模块隔离也行；限界上下文是模型边界，不等于立即拆一个微服务。只有独立部署、团队所有权或扩容确有收益时，才值得支付网络调用和跨系统一致性的成本。

## 聚合设计原则

限界上下文划定「词和规则」适用的范围；聚合划定「一次本地写入必须守住什么」的范围。订单聚合可包含订单行及成交金额，以守住「金额不匹配的确认不能把订单变成已支付」。以下是 Java 领域方法示意，省略持久化和货币类型；实际系统还应校验币种及支付与订单的绑定。

```java
enum OrderStatus { AWAITING_PAYMENT, PAID, CANCELLED }

record PaymentConfirmed(String paymentId, long amountInCents) {}

final class Order {
    private final long totalInCents;
    private OrderStatus status = OrderStatus.AWAITING_PAYMENT;
    private String confirmedPaymentId;

    Order(long totalInCents) {
        this.totalInCents = totalInCents;
    }

    void confirmPayment(PaymentConfirmed fact) {
        if (fact.amountInCents() != totalInCents) {
            throw new IllegalArgumentException("支付金额与订单不符");
        }
        if (status == OrderStatus.PAID
                && fact.paymentId().equals(confirmedPaymentId)) {
            return; // 同一支付结果重复投递
        }
        if (status != OrderStatus.AWAITING_PAYMENT) {
            throw new IllegalStateException("当前状态不能确认这笔支付");
        }
        confirmedPaymentId = fact.paymentId();
        status = OrderStatus.PAID;
    }
}
```

应用层根据确认消息中的订单号加载聚合，先校验输入，再调用领域方法。并发确认不是靠几个 if 就能挡住的；保存时需要版本比较或数据库并发控制。已经取消的订单收到一笔真实支付也不能只是吞掉异常：应进入核对与退款流程，不能为了处理迟到的事件把订单悄悄变回「已支付」。

## 用反例检查边界

1. 改目录售价后，既有订单仍能按原价展示；只变更一边不需要修改另一边的表结构。
2. 重复收到同一笔支付不会重复确认，不同流水号的确认不会覆盖原流水。
3. 「已支付但无法履约」可以明确交给退款或人工核对，而不是由每个模块自行写同一个状态。
4. 如果团队无法解释一条规则属于哪个上下文，先澄清业务语言和负责人，再决定服务应该怎样拆。

参考：[Microsoft 的领域分析指南](https://learn.microsoft.com/en-us/azure/architecture/microservices/model/domain-analysis)与[战术 DDD 指南](https://learn.microsoft.com/en-us/azure/architecture/microservices/model/tactical-ddd)。跨模块如何可靠传递已发生的事实，见[事件驱动架构实践]({% post_url 2024-12-15-event-driven-architecture %})。
