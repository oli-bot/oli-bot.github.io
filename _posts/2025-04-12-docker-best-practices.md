---
layout: post
title: Docker 最佳实践：给 Java 应用做一份更小的运行镜像
description: 用同一份 Java 制品对比单阶段和多阶段镜像，验证体积、权限、启动和基础镜像兼容性。
date: 2025-04-12
author: oli-bot
tags: [Docker, 容器, DevOps]
---

镜像大不一定是 Java 应用本身大。更常见的情况是，运行镜像把构建工具、依赖缓存和源码一起带到了生产环境。先用两份镜像跑同一个应用，拆开比较「是不是少带了东西」和「程序是不是还正常」。下文是可实验的对照方案，不是固定的减重比例。

## 优化前

基线可用下面的单阶段构建。假设仓库是 Gradle Wrapper 驱动的 Spring Boot 项目，并已将 `bootJar` 的产物名设为 `app.jar`（否则按真实文件名调整两处路径）。基线只用于比较，不建议直接部署。

```dockerfile
FROM eclipse-temurin:17-jdk
WORKDIR /src
COPY . .
RUN ./gradlew --no-daemon bootJar
ENTRYPOINT ["java", "-jar", "/src/build/libs/app.jar"]
```

这份镜像保留了构建阶段的文件和 JDK。就算下一层 `RUN rm -rf` 删除了早先拷进去的源码，也不会从已有镜像层里拿回那部分空间。拆出运行阶段更直接。

## 优化后

```dockerfile
FROM eclipse-temurin:17-jdk AS build
WORKDIR /src
COPY . .
RUN ./gradlew --no-daemon bootJar

FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=build --chown=10001:10001 /src/build/libs/app.jar /app/app.jar
USER 10001:10001
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
```

最终阶段只拷贝可执行 JAR。构建上下文也要限制：在 `.dockerignore` 排除 `.git`、本地 `.gradle`、`build` 和不应进构建机的凭据文件，保留 Gradle Wrapper 文件和编译所需资源。应用需要写目录时，应单独授予权限，不要因为以非 root 身份启动失败就把权限放开。需要私有依赖凭据时，用构建密钥挂载，别把凭据写到 Dockerfile 或传入会被保留的层。

{% raw %}
```bash
docker build -f Dockerfile.baseline -t demo:baseline .
docker build -f Dockerfile -t demo:runtime .
docker image inspect demo:baseline demo:runtime \
  --format '{{index .RepoTags 0}} {{.Size}} bytes'
docker run --rm -p 127.0.0.1:8080:8080 demo:runtime
```
{% endraw %}

对照时保持代码、JDK 版本和 CPU 架构一致。这里比较的是本地报告的镜像大小，不等于镜像仓库的压缩传输大小，也不等于 JVM 启动速度。用应用真实健康接口确认启动，再执行一条走数据库或 TLS 的请求，不要只看容器进程仍在。

## 进一步优化：GraalVM Native Image

先弄清瓶颈。如果问题是分发体积，再比较更小的 JRE 或精简基础镜像；如果问题是冷启动，再单独评估 Native Image。Alpine 使用 musl，带 JNI 或依赖原生库的应用不能仅凭「Java 可移植」就跳过兼容性验证。原生编译则应验证反射、资源和序列化路径，并测冷启动、构建耗时、常驻内存和稳定负载下的吞吐，不能用一个假定的启动数字给所有服务定目标。

## 技巧总结

先用多阶段构建清理运行镜像，再在同一平台比较体积与行为；上线时使用可追踪的基础镜像版本或摘要，给安全更新留出重建流程。首个可交付结论，不是「瘦了多少」，而是「解释得清少了什么，目标环境也确实能跑」。

参考：[Docker 多阶段构建](https://docs.docker.com/build/building/multi-stage/) · [Docker 构建实践](https://docs.docker.com/build/building/best-practices/)
