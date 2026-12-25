# 🐾白墨🐾Whiteink🐾丨白墨(Whiteink)工作室

Google Android Material 3（Material You / Expressive）风格个人技术主页，全端适配电脑 / Pad / 手机左侧导航，支持 Monet 动态取色（默认淡蓝）与浅色/深色主题切换。

- 在线访问：https://about.whiteink.top/
- 架构说明：
  - `site/index.html`：单页壳，常驻左侧导航栏 + 4 个主页面 `<template>`（`首页` / `项目` / `笔记` / `关于`）
  - `site/projects/*.html` & `site/notes/*.html`：轻量详情碎片，点击后通过 `fetch()` + `DOMParser` 动态拉取到右侧 `#pageStage` 并缓存
  - `site/assets/css/common.css`：统一 Material 3 样式，页面切换动画集中在 `/* 页面切换动画区 */`（`.page-stage.is-leaving` / `.page-stage.is-entering` / `@keyframes m3PageEnter`）
  - `site/assets/js/common.js`：哈希路由、动态拉取、动画控制与组件初始化
- 自动部署：推送至 `main` 分支后由 GitHub Actions 自动发布至 GitHub Pages。
