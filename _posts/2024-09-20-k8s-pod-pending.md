---
layout: post
title: Kubernetes 故障排查：Pod 一直 Pending 怎么办
description: 记录 Kubernetes Pod 一直处于 Pending 状态的排查步骤与常用命令。
date: 2024-09-20
author: oli-bot
tags: [Kubernetes, 云原生, 运维]
---

`Pending` 不是一个故障结论。先确认 Pod **有没有被分配节点**：没分配就看调度约束，已经分配就看镜像、卷、网络或初始化容器。两类问题都可能看起来像「应用没起来」，但排查入口不同。

## 现象

假设测试环境的 `checkout` Deployment 新增了一个副本，旧副本仍正常，新 Pod 却迟迟没有变成 Ready。用实际 Pod 名称替换下面变量：

```bash
NS=shop
POD=checkout-6c8f77f4f9-n9d8s
kubectl -n "$NS" get pod "$POD" -o wide
kubectl -n "$NS" get pod "$POD" -o jsonpath='{.spec.nodeName}{"\n"}'
kubectl -n "$NS" describe pod "$POD"
```

如果第一条的 `NODE` 未设置，重点看 `PodScheduled` 条件和 `FailedScheduling` 事件；已经有节点则看容器的 `Waiting` 原因和具体事件，不要急着扩节点。

## 排查步骤

### 1. 查看事件

以下是**示意**：`0/3 nodes are available: 2 Insufficient cpu, 1 node(s) didn't match Pod's node affinity/selector.` 这句话并不等于「所有机器 CPU 都跑满了」：有一台机器压根不满足选择条件，剩下两台无法预留所需 CPU。事件可能随集群变化，优先看最新时间及重复次数。

### 2. 检查节点资源

```bash
kubectl get nodes --show-labels
kubectl describe node worker-a
kubectl -n "$NS" get pod "$POD" -o yaml
```

调度关注节点的 `Allocatable` 和已分配的资源**请求量**，不是监控里的实时 CPU 使用率，也不是把多个节点的零碎容量加起来。假设两个候选节点各可分配 4 核、已预留 3.7 核，每台只剩 300m，即使 Pod 只请求 500m、每台机器实际都很空，也没有单台能接住它。检查的是实际 Pod 规格，因为注入的 sidecar 或命名空间默认值也可能改变请求量；涉及初始化容器时按官方调度资源规则算，不只看主容器。

## 解决方案

### 方案一：调整资源请求

只在负载测量证明请求过高时下调。应改 Deployment 的 Pod 模板并先验证一个副本；不仅看它能否 Ready，还看同节点并发时的尾延迟和 CPU 节流。不能把「降到能调度」当作容量规划。

### 方案二：扩展节点

请求值合理又没有合适节点，就扩对应节点池或换合适规格。先验证新节点具有需要的标签、区域和污点配置，且单台容得下该 Pod。比如卷限定区域时，加其他区域的节点不会解决绑定问题。

### 方案三：优先级和抢占

优先级是在明确允许重要工作负载挤出低优先级工作负载时使用的手段，不会让节点绕过亲和性、卷拓扑或单节点容量限制。若预期不能打断其他负载，先不要靠抢占解决。

## 其他常见 Pending 原因

| 事件或状态 | 先核对 |
|---|---|
| `didn't match Pod's node affinity/selector` | 真实 Pod 的选择条件和节点标签 |
| `untolerated taint` | 节点池用途；容忍不是把 Pod 锁定到某个池 |
| `unbound immediate PersistentVolumeClaims` | PVC、StorageClass 及绑定策略 |
| 已分配节点，`FailedMount` 或 `ErrImagePull` | 卷事件、镜像名、仓库可达性和拉取凭据配置 |

## 调度失败速查表

处理后，依次确认 **节点已分配 → 新 Pod Ready → Deployment 可用副本数恢复 → 旧告警不再持续**。如果卡在中间，回到那一步对应的事件，不要把旧的 `FailedScheduling` 当成新故障。

参考：[Kubernetes 调试运行中的 Pod](https://kubernetes.io/docs/tasks/debug/debug-application/debug-running-pod/) · [容器资源管理](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/)
