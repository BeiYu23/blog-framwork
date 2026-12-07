---
title: 示例：容器查询
link: note/front-end/sample
date: 2026-01-02 09:00:00
categories:
  - [笔记, 前端]
tags:
  - css
description: 演示嵌套分类目录与代码块的渲染。
cover: /img/cover/3.webp
---

嵌套分类的文章放在 `note/front-end/` 目录下，frontmatter 里写作 `categories: [[笔记, 前端]]`。

## 容器查询

```css
.card-container {
  container-type: inline-size;
}

.card {
  @container (min-width: 30rem) {
    flex-direction: row;
  }
}
```

改完 `config/site.yaml` 后记得重启 dev 或重新构建。
