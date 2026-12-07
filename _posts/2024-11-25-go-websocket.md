---
layout: post
title: Go 语言实现高并发 WebSocket 服务
description: 从慢连接和广播背压出发，用 Go 设计有界队列、单写循环和可验证的 WebSocket 服务。
date: 2024-11-25
author: oli-bot
tags: [Go, WebSocket, 高并发]
---

假设你在做一个任务进度面板：服务器会向同一个项目的浏览器推送状态，但个别用户的网络很慢。一个浏览器收不动时，其他人也开始晚几秒收到消息。此时先别问「一个节点能撑多少连接」，先定位：一个慢连接是否能阻塞整个房间？

## 架构演进

### V1: 简单实现

最直接的写法，是收到一条事件便循环对所有连接调用 `WriteMessage`。它把最快和最慢的客户端绑在了一起：循环写到某个拥塞连接时，排在后面的正常连接也得等。另一个常见误区是每次写入都开 goroutine，它把排队转移到了 goroutine，而且同一连接可能出现并发写。

### V2: 连接池 + 消息队列

这里的「连接池」是活跃客户端注册表，不是可以借还同一 socket 的资源池。可以让一个 Hub 循环独占注册表，每条连接有一个有界发送队列。Hub 只分发；每条连接一个写循环消费自己的队列，一个读循环处理消息与控制帧。以下是 Hub 的核心片段，注册、注销也要由同一个循环处理：

```go
type Client struct {
	send chan []byte // 在注册客户端时建立，例如 make(chan []byte, 32)
}

type Hub struct {
	clients map[*Client]struct{}
}

// 必须由 Hub 循环调用；发布出去的字节切片不再修改。
func (h *Hub) broadcast(message []byte) {
	for c := range h.clients {
		select {
		case c.send <- message:
		default:
			h.remove(c)
		}
	}
}

func (h *Hub) remove(c *Client) {
	if _, exists := h.clients[c]; !exists {
		return
	}
	delete(h.clients, c)
	close(c.send)
}
```

队列满时踢掉慢连接，适合「重连后先读取最新状态」的进度面板。聊天记录或订单变更不能只靠断线重连恢复：给事件编号，客户端从最后确认的位置补拉，或用持久日志保存可重放事件。是否断开、是否允许合并旧状态，应该是产品语义，不是缓冲区碰巧满了才决定。

`Gorilla WebSocket` 的连接支持一个并发读者和一个并发写者。写循环每次写之前都应设置写期限，读循环持续读取以处理关闭及 ping/pong 帧。任一循环结束都要推动连接关闭和注销；上面的 `remove` 可重复调用，但只有 Hub 能关闭发送队列。特别注意：关闭队列后，range 仍会读取已缓冲的消息。如果产品要求立即踢掉慢连接，应该另外关闭底层连接来中断阻塞 I/O，不要指望关闭 channel 就能立即让 socket 退出。

## 关键优化点

1. **限制消息和队列**：设置读取大小上限；队列深度按消息体积和连接数一起算。单条广播共享同一不可变缓冲区时，不要在所有写入完成前把它放回池里。
2. **先测分配，再上对象池**：记录堆、goroutine、GC 和写超时。先核对清理逻辑，不要把调低 Go 栈上限当作缩小每条连接内存的优化。
3. **检查三层超时**：应用心跳、代理空闲超时、客户端重连窗口要匹配。文件描述符和反向代理的连接限制也需要按实际环境度量。

## 性能指标

可以用三轮压测验收：只保持空闲连接，正常速率持续广播，再让少数客户端停止读取。保持相同消息体和广播频率，记录端到端 P95/P99、慢连接驱逐数、队列积压和断开后 goroutine、文件描述符的恢复情况。若单一 Hub 的循环广播成为热点，再按房间分片；多节点的消息分发和断线补拉要另行验证，不用一个脱离硬件和负载的连接数作为承诺。

参考：[Gorilla WebSocket 并发与控制帧契约](https://github.com/gorilla/websocket/blob/main/doc.go)、[官方聊天示例的读写循环](https://github.com/gorilla/websocket/blob/main/examples/chat/client.go)。
