# @fantwo/imgcrypt

把一张隐私图片藏在一张封面图后面。

**加密后的文件仍然是合法图片**——浏览器、缩略图、CDN 缓存都照常工作，看到的是封面。只有知道密码的人能解出藏在后面的那张图。

## 为什么是这个结构

```
┌──────────────────────────┬──────────────┬───────────┐
│ 封面图（webp/jpeg/png）    │   密文        │  trailer  │
└──────────────────────────┴──────────────┴───────────┘
                            ↑ magic number 在这里，紧跟封面
```

密文**追加**在真实封面图之后，而不是套一层自己的容器。原因：

- 文件在仓库、RSS、CDN 里看起来就是一张普通图片，没有任何「这里藏了东西」的标记
- 静态站点可以直接发布它，不需要服务端配合
- 抓取工具、预览图、图片查看器全部正常工作

读取时**从文件末尾向前扫描** magic number，而不是解析封面结构——图片格式尾部有变长数据（EXIF、ICC、动画帧），偏移量无法从封面推导。

trailer 里的 salt / IV / 迭代次数都是公开的。这是必须的：不解密就不知道这些参数，也就推不出密钥。公开它们不降低安全性。

## 加密强度

| 环节 | 用的是 |
|---|---|
| 密钥派生 | PBKDF2-HMAC-SHA256 × 210,000 |
| 加密 | AES-256-GCM（认证加密，篡改即失败） |
| salt | 16 字节，每次随机 |
| IV | 12 字节，每次随机 |

密码**永远不离开本地**：解密在浏览器里跑，页面只发布密文。

## 命令行

```bash
# 藏一张图
node tools/imgcrypt/bin/imgcrypt.mjs hide \
  --secret private.png --cover public.webp --out photo.imgc.webp

# 解出来
node tools/imgcrypt/bin/imgcrypt.mjs reveal --in photo.imgc.webp --out private.png

# 看信息（不需要密码）
node tools/imgcrypt/bin/imgcrypt.mjs info --in photo.imgc.webp
```

不传 `--password` 时会提示输入，避免密码进 shell 历史。也可以用环境变量 `BLOGIFY_KEY_DEFAULT`（与文章加密共用同一个）。

## 在文章里用

```markdown
:::private-image{src="/img/private/photo.imgc.webp" alt="海边" caption="2026 夏"}
:::
```

页面输出一个 `<figure>`，带 `data-*` 属性，**里面是空的**——构建期不生成任何表示「这里有隐藏图片」的标记。封面 `<img>` 和密码框由 `src/scripts/private-image.ts` 在浏览器里挂上。

没有密码的人看到封面和一个小解锁条，仅此而已。

## API

```js
import { hideImage, revealImage, coverOf, isEncrypted } from '@fantwo/imgcrypt';

const wrapped = await hideImage({ secret, cover, password });
const found = await revealImage(wrapped, password); // { bytes, mime, dataUrl } 或 null
const coverBytes = coverOf(wrapped);                // 不需要密码
```

`revealImage` 在密码错误时返回 `null`，与「文件里没有加密内容」**完全一样**——调用方无法区分这两种情况，也不应该能区分。

## 重要：封面会被人看到

封面是公开的。选一张**不敏感**的图做封面——一张风景、一张占位图。加密保护的是后面的密文，不是封面本身。

## 目录

```
tools/imgcrypt/
├── src/format.js    容器格式：magic number、trailer 读写
├── src/crypto.js    PBKDF2 + AES-GCM（只用 Web Crypto，Node 和浏览器通用）
├── src/index.js     hideImage / revealImage / coverOf / isEncrypted
├── bin/imgcrypt.mjs 命令行
└── test/            14 项测试
```

## 测试

```bash
node tools/imgcrypt/test/imgcrypt.test.js
```

覆盖：加密文件仍是合法图片、magic number 定位、密码错误与无加密内容不可区分、篡改密文失败、salt/IV 每次不同、截断文件安全返回、非图片拒绝。
