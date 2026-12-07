---
layout: post
title: Go 1.22 泛型实战：通用切片与队列的设计取舍
description: 从 Filter、Map 和 FIFO 队列入手，说明什么时候该用泛型，以及如何测试类型和内存行为。
date: 2024-09-10
author: oli-bot
tags: [Go, 泛型, 编程语言]
---

假设接口先从订单里筛出已支付项，再生成用于导出的订单编号。另一个接口需要对告警做同样的筛选和转换。两处真正相同的是「遍历、保序、构造结果」，筛选条件和业务字段却完全不同。这种结构相同、类型不同的代码适合提取泛型；具体的业务规则仍放在各自调用点。

## 实战案例

### 通用切片操作

下面是独立的 Go 示例。约定返回一个新切片，不重排、不改写输入；空输入也返回长度为零的非 nil 切片。这对输出 JSON 数组有用，但内存受限的服务也可以选别的约定，关键是公开并测试它。

```go
package main

import "fmt"

func Filter[T any](in []T, keep func(T) bool) []T {
	out := make([]T, 0)
	for _, v := range in {
		if keep(v) {
			out = append(out, v)
		}
	}
	return out
}

func Map[T, U any](in []T, transform func(T) U) []U {
	out := make([]U, len(in))
	for i, v := range in {
		out[i] = transform(v)
	}
	return out
}

type Order struct {
	ID   string
	Paid bool
}

func main() {
	orders := []Order{
		{"A-001", true}, {"A-002", false}, {"A-003", true},
	}
	paid := Filter(orders, func(o Order) bool { return o.Paid })
	ids := Map(paid, func(o Order) string { return o.ID })
	fmt.Println(ids) // [A-001 A-003]
}
```

`T any` 的意思是实现不对元素做类型假设；相等比较需要 `comparable` 等合适的约束，但比较业务对象通常更适合由调用者传函数。这里编译器能从实参推导类型参数，不需要每次显式写出类型。注意「新切片」并不等于深拷贝：指针、map 等引用值复制后仍可能指向同一份数据，回调也不该偷偷修改输入。如果项目已有标准库 `slices` 能满足需求，就不要为了统一名字再包一层。

### 泛型队列

队列的约定是先入先出。空队列返回零值和 `false`，这样入队的整数零或空字符串不会和「没有元素」混淆。下面只实现单线程场景，保留零值可直接使用的特性。

```go
type Queue[T any] struct {
	items []T
}

func (q *Queue[T]) Enqueue(item T) {
	q.items = append(q.items, item)
}

func (q *Queue[T]) Dequeue() (item T, ok bool) {
	if len(q.items) == 0 {
		return item, false
	}
	item = q.items[0]
	clear(q.items[:1])
	q.items = q.items[1:]
	if len(q.items) == 0 {
		q.items = nil
	}
	return item, true
}
```

清空旧槽位，是为了不让底层数组继续保留对已出队对象的引用。把空队列设为 nil 则让队列不再持有底层数组；代价是清空后重新入队要再次分配。长寿命、高吞吐队列可以考虑环形缓冲区；多个 goroutine 生产、消费并需要等待时，可以先判断带缓冲的 channel 是否已经表达了你需要的语义，不要把上面这个切片队列直接并发共享。

## 怎么验证值得抽象

- 对 `Filter` 检查空输入、全保留、全过滤、顺序与输入不变；对 `Map` 至少试一次输入和输出类型不同。
- 对队列检查出队顺序、空队列、零值入队以及清空后再次入队。对指针元素，检查出队槽位是否释放了引用。
- 用 `go test -bench . -benchmem` 对比确定类型的原实现和泛型版本。如果代码更难读，或者两处实现的业务语义还在分化，先不要抽取。

延伸阅读：[Go 官方的泛型选型建议](https://go.dev/blog/when-generics)、[Go 1.22 与泛型切片的内存行为](https://go.dev/blog/generic-slice-functions)。
