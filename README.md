# astro-fantwo

**Language:** **中文** | [English](./docs/README.en.md) | [日本語](./docs/README.ja.md)

一个基于 Astro 的静态博客框架：粉蓝配色、萌系风格，面向个人站。

除常规博客能力外，它内置三件别的框架少见的东西：

- **[专属小站](#专属小站someone)** — 给一个人建的页面，不只是一个分类
- **[加密内容](#加密内容)** — 文章和图片都能加密，静态站也能藏住隐私
- **[Blogify 插件](#blogify--markdown-转博客插件)** — 右键 Markdown，AI 补 frontmatter

---

## 出处与许可证

本项目基于 [astro-koharu](https://github.com/cosZone/astro-koharu) 修改而来。主题的设计与大部分基础能力来自上游；本仓库重命名了项目自有的 CLI 与标识，并新增了上面三块功能。

**许可证 AGPL-3.0**，详见 [LICENSE](./LICENSE)。使用、修改和部署前请先读它。

仍保留上游命名的只有外部依赖，它们不在本仓库内，改名会让依赖装不上：

| 保留项 | 是什么 |
| --- | --- |
| `@coszone/koharu-astro` | npm 包，碎碎念功能用 |
| `koharu-suite` | 可选的碎碎念后端服务 |
| `cosZone/astro-koharu` | 上游仓库链接 |
| `astro-koharu-guide.md` | 上游的使用指南文件 |

---

## 快速开始

需要 **Node.js ≥ 22.20.0** 和 **pnpm 10.28.2**。

```bash
git clone https://github.com/BeiYu23/blog-framwork.git
cd blog-framwork
pnpm install
pnpm dev          # http://localhost:4321
```

接着改 `config/site.yaml` 里的站点名、作者、域名、头像，用自己的内容替换 `src/content/blog/` 下的两篇示例文章。

**改完 `config/site.yaml` 必须重启 dev** —— YAML 在构建期被缓存，热更新读不到。

### 常用命令

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | 开发服务器 |
| `pnpm build` | 生产构建到 `dist/` |
| `pnpm check` | 类型检查 |
| `pnpm lint` | Biome 检查（`pnpm lint:fix` 自动修） |
| `pnpm test` | 全部测试 |
| `pnpm fantwo new post` | 交互式新建文章 |

---

## 写文章

文章放在 `src/content/blog/`，按分类分目录：

```
src/content/blog/
├── life/          → 分类「随笔」
├── note/          → 分类「笔记」
│   └── front-end/ → 嵌套分类「前端」
└── someone/       → 分类「某人」（首页单独展示）
```

目录名是 URL slug，中文分类名在 `config/site.yaml` 的 `categoryMap` 里映射：

```yaml
categoryMap:
  随笔: life
  笔记: note
  某人: someone
```

frontmatter：

```markdown
---
title: 我的第一篇文章
link: life/hello          # 必填，等于 分类目录/文件名（不带 .md）
date: 2026-01-01 09:00:00
categories:
  - 随笔                   # 写中文，不是 slug
tags: [生活]
description: 一句话摘要
cover: /img/images/1.webp  # 不写则从随机池取
---

正文。
```

**`link` 漏了会被构建拦住**，补上即可。文件名不要用中文或空格。

---

## 专属小站（`/someone`）

给一个人建的页面：她的资料、在一起天数、纪念时间线、相册，以及和她相关的文章。

它不是分类页，而是一个独立页面。所有内容在 `config/site.yaml` 的 `someoneSite:` 段：

```yaml
someoneSite:
  enabled: true
  name: 她
  avatar: /img/images/16.webp
  since: 2026-01-01          # → 「在一起 第 N 天」实时计数
  bio:
    - 想对她说的话，一行一条
  photos:                     # 相册，点击走全站灯箱
    - src: /img/private/someone-1.imgc.webp
      caption: ''
  milestones:                 # 纪念日，自动按时间排序，当天高亮
    - date: 2026-01-01
      title: 在一起
```

天数和纪念日倒数是**浏览器端实时算**的，静态站上不会过期。

### 该分类的入口全部指向小站

`homeShowcase.someoneCategory` 指定的那个分类（默认「某人」），所有链接都指向 `/someone`：

- 文章页的分类面包屑
- 文章卡片的分类标签
- 分类树与分类列表页

同时**不再生成** `/categories/<该分类>` —— 小站已经列了同样的文章还带她的资料，留着只会多一个只能手敲 URL 访问的重复页，还会进 sitemap 和搜索索引。

把 `someoneSite.enabled` 改成 `false`，两条规则同时失效，分类页恢复。

---

## 加密内容

静态站也能藏住隐私。密码只在构建期和浏览器里出现，从不外传。

### 加密文章

```
vault/                  ← 明文，git 忽略
  diary.md
.env.local              ← 密码，git 忽略
src/content/blog/...    ← 密文，提交
```

`vault/diary.md`：

```markdown
---
title: 某天的事
keyRef: default
categories: someone
---

正文随便写。
```

`.env.local`：

```bash
BLOGIFY_KEY_DEFAULT=你的密码
```

然后 `pnpm encrypt-post vault/diary.md default`。构建时也会自动跑 `encrypt-post --all`。

算法 PBKDF2-HMAC-SHA256 ×100k + AES-256-GCM。详见 [加密文章文档](./docs/encrypted-posts.md)。

### 加密图片

`tools/imgcrypt/` 把一张隐私图藏在一张封面图后面。**加密后的文件仍是合法图片**——浏览器、缩略图、CDN 都照常工作，看到的是封面：

```
┌────────────────────┬──────────┬──────────┐
│ 封面图（可正常显示）  │  密文     │ trailer  │
└────────────────────┴──────────┴──────────┘
                       ↑ magic number 紧跟封面
```

```bash
# 藏一张图
node tools/imgcrypt/bin/imgcrypt.mjs hide \
  --secret private.png --cover public.webp --out photo.imgc.webp

# 解出来
node tools/imgcrypt/bin/imgcrypt.mjs reveal --in photo.imgc.webp --out private.png
```

在文章里用：

```markdown
:::private-image{src="/img/private/photo.imgc.webp" alt="海边" caption="2026 夏"}
:::
```

页面只输出一个**空的** `<figure>`，封面 `<img>` 和密码框由浏览器挂上——构建产物里没有任何暴露「这里藏了东西」的标记。

相册里则是**一个密码框解锁整组照片**。

> **封面是公开的。** 选一张不敏感的图做封面，**绝不能**用被隐藏的那张——那样等于没加密。

> **加密图不要用图片压缩工具处理。** 密文追加在封面之后，任何缩放或重编码都会丢掉它。

详见 [imgcrypt 文档](./tools/imgcrypt/README.md)。

### 安全边界

密文是公开的，可以被下载后离线破解，不限次数、不锁定、不留痕迹。

**防线是密码强度，不是算法。** AES-256-GCM 无法攻破，攻击者只能猜密码。一个有规律的 10 位密码在字典攻击下可能几分钟就被破。

---

## Blogify — Markdown 转博客插件

`tools/blogify/` 是一个 VS Code 插件：右键一篇 Markdown，AI 补 frontmatter、分类和 tag，**正文原样保留**。

```
右键 .md → Blogify: 生成博客文章
```

- 分类选择器扫描内容目录下的文件夹，新建目录即新分类
- 三种接口：OpenAI 兼容 / Anthropic / 完全自定义
- 失败一律可见：发请求前预检配置，错误信息带实际请求地址

```bash
cd tools/blogify && pnpm install && pnpm compile
code --extensionDevelopmentPath="$PWD"
```

详见 [Blogify 文档](./tools/blogify/README.md)。

---

## 其他能力

| 场景 | 说明 |
| --- | --- |
| 分类与标签自动映射 | `js`→`JavaScript`、`cpp`→`C++` 等 65 条内置词表，构建时自动生成映射表；改 `config/taxonomy.yaml` 可覆盖 |
| 首页横板 | 新闻轮播 + 精选分类 + 头像卡 + 分类条，全部由 `config/site.yaml` 的 `homeShowcase:` 驱动 |
| 分类封面三种模式 | `fixed` 指定图 / `post` 跟随文章封面 / `random` 从池子抽（按分类哈希，不抖动） |
| 侧栏 | 双头像、句签无缝滚动、日历、运行天数、访问量（三个 provider 依次回退） |
| 开屏图 | 横竖双图，窄屏自动切换；`hero.fullScreen: true` 时铺满视口 |
| 写作室 | 浏览器内 Markdown 编辑器，实时预览 |
| 丰富正文 | GFM、代码高亮、数学公式、Mermaid、Shoka 提醒块 / 折叠 / 标签卡 / 注音 / 练习题 |
| 搜索 | Pagefind 静态搜索，无后端 |
| 多语言 | 中英日韩 UI 字典，内容翻译、hreflang、按语言 RSS |

完整列表见[上游使用指南](./src/content/blog/tools/astro-koharu-guide.md)。

---

## 部署

> **本仓库不含任何 CI，也不部署站点。** 克隆的人用它搭自己的博客，由自己的托管平台（EdgeOne / Vercel / GitHub Pages…）触发构建和发布。

```bash
pnpm build      # 产出 dist/
pnpm preview    # 本地预览
```

### 站点根 / 子路径

靠两个环境变量区分，不需要改源码：

| 变量 | 作用 | 不设时 |
| --- | --- | --- |
| `SITE_URL` | 覆盖 `site.url`，决定 canonical / sitemap / RSS 的绝对地址 | 用 `config/site.yaml` 的值 |
| `PUBLIC_BASE_PATH` | 站内链接前缀（Astro `base`） | 从 `SITE_URL` 的路径段自动推导 |

```bash
# 独立域名（根路径）
SITE_URL=https://blog.example.com pnpm build

# GitHub Pages 项目页（子路径自动推导）
SITE_URL=https://user.github.io/my-blog pnpm build
```

**根路径部署不要设 `PUBLIC_BASE_PATH`** —— 设了会把所有链接推到 `/xxx/` 下而 404。

> Windows Git Bash 用 `MSYS2_ENV_CONV_EXCL=PUBLIC_BASE_PATH` 豁免这个变量。
> `MSYS_NO_PATHCONV=1` 会连 pnpm 自身的 shim 一起豁免，导致 pnpm 启动失败。

### EdgeOne

| 项 | 值 |
| --- | --- |
| 框架预设 | Astro |
| 根目录 | `/` |
| 输出目录 | `dist` |
| 安装命令 | `pnpm install --frozen-lockfile` |
| 构建命令 | `pnpm build` |
| 环境变量 | `SITE_URL` = 你的站点地址（**不要**设 `PUBLIC_BASE_PATH`）|

用加密内容时，把 `BLOGIFY_KEY_DEFAULT` 也配进环境变量，否则构建会因缺密钥失败。

### GitHub Pages

在**你自己的仓库**里写一个流水线：checkout → pnpm install → `pnpm build` → `upload-pages-artifact`（`path: dist`）→ `deploy-pages`。仓库设置里把 Pages Source 选成 **GitHub Actions**。

---

## 配置

| 文件 | 管什么 |
| --- | --- |
| `config/site.yaml` | 站点信息、分类、系列、功能开关、首页横板、专属小站、加密图片池 |
| `config/i18n-content.yaml` | 分类与系列的多语言翻译 |
| `config/taxonomy.yaml` | 分类 / 标签展示名的手工覆盖（可选） |
| `.env.local` | 加密密码（git 忽略） |

---

## 约定与陷阱

- **换行必须是 LF**。`.gitattributes` 已声明 `* text=auto eol=lf`，不要删；新克隆若报大量格式错，先 `git add --renormalize .`
- **`src/lib` 不允许 import `@constants/site-config`**，依赖方向是 pages → components → hooks → lib → constants
- **root 页面新增 `.astro` 必须同步加 `src/pages/[lang]/` 镜像**，否则构建失败
- Astro 模板里不要在 JSX 属性列表中间写 `//` 注释，会被当成属性名
- 非中文 locale 关闭后，`src/content/blog/{en,ja,ko}/` 不再生成路由

---

## 目录

```
config/            站点配置
src/content/blog/  文章
src/pages/         路由（[lang]/ 为多语言镜像）
src/components/    Astro / React 组件
src/lib/           纯函数与数据层
src/styles/        样式
public/            静态资源
scripts/           Fantwo CLI 与生成脚本
tools/imgcrypt/    图片加密
tools/blogify/     VS Code 插件
docs/              文档
```

---

## 鸣谢

主题设计与基础能力来自 [astro-koharu](https://github.com/cosZone/astro-koharu)，整体设计灵感来自 Hexo 的 [Shoka](https://shoka.lostyu.me/computer-science/note/theme-shoka-doc/) 主题。

---

## License

**AGPL-3.0** — 见 [LICENSE](./LICENSE)。
