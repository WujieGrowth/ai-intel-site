# 示界

示界是一个静态站点。定时公开采集读取注册表里已经开启、并且排进定时任务的来源。只保存标题、来源时间、官方链接和最少量的事实元数据，不转载正文：

- **arXiv**：描述性元数据（标题、作者、分类、标识和摘要页链接）。不保存摘要正文，也不保存 PDF。
- **NIST**：公开 RSS 的标题、链接和来源时间。不抓文章正文。
- **OpenAI**：只保存标题、时间和官方链接。客户案例、广告和学习演示不进入列表。没有核对到可以转载全文的许可。
- **Google DeepMind**：只保存标题、时间和官方链接。供稿摘要经常为空。空摘要不补写，有摘要也不转载。
- **Hugging Face**：博客混有官方帖和社区帖。`/blog/<一篇>` 以及官方组织路径 `/blog/huggingface/<一篇>` 标为 Hugging Face。其他 `/blog/<组织>/<一篇>` 标为「Hugging Face 社区」，作者标识取自网址，不写成官方公告。不转载正文。
- **Claude 平台**：`platform.claude.com` 上的产品与 API 发布说明，不是 Anthropic 的全部新闻。不转载说明正文。
- **Mistral**：只保存标题、时间和官方链接。供稿的 HTTP 类型可能是 text/plain，只根据正文是否为 XML 接收。不转载正文。
- **GitHub 变更日志**：`github.blog` 的 RSS。只保留标题或分类明确涉及 AI、Copilot 或 models 的条目。不转载正文。
- **Claude Code**：`code.claude.com` 上的工具发布说明，已经排进定时采集，不是只作引用的主机，也不是 Anthropic 的全部新闻。不转载说明正文。
- **HF 每日论文**：JSON 接口只取第一页。保存标题、作者、规范链接和来源日期。不保存摘要或 PDF。同一篇 arXiv 论文只保留一条。
- **NVIDIA 技术博客**：`developer.nvidia.com` 的 Atom。只保留最近 10 条与推理、训练、模型或基础设施相关的标题、时间和官方链接。不转载正文。

**PyTorch GitHub Atom 保持关闭。** 公开 Atom 里混有提交说明，提交正文的再分发范围没有按仓库许可证逐条确认，所以不采集。

页面、RSS 和搜索都只渲染已经发布的公开条目。优先级默认是 P2：没有买方或付款证据时，不把观察写成收入。来源日期保留原文的精度，不补年份、时刻或时区。

**生财AI情报不是上面的列表。** 这些定时来源不能代替它。生财桥是本地文件适配器，还没有接通，也没有排进定时任务，也没有供稿地址。仓库里没有生财的接口、登录或令牌。定时任务和 Actions 不调用这条桥。会员内容不会入库。

代码按 [MIT](LICENSE) 授权。

## 公开地址

GitHub 项目页的 base 是 `/ai-intel-site/`，站点源是 `https://wujiegrowth.github.io`。

页面是否已经能打开，以该地址的 HTTP 响应为准。本文件不把某一次构建写成已经上线。

页脚链到「本刊说明」（base 下的 `about/`）和「过刊」（base 下的 `back-issues/`）。主导航只有最新、归档和 RSS。

## 本地检查

需要 Node.js 22。

```bash
npm ci
npm run check
npm test
npm run build
npm run scan
npm run smoke:base
```

生产构建：

```bash
PUBLIC_BASE_PATH=/ai-intel-site/ PUBLIC_SITE_URL=https://wujiegrowth.github.io npm run build
```

`npm run collect` 只抓取注册表里 `channel` 为 `native-public` 且 `scheduled` 为 true 的来源。失败时保留上一份已发布数据。来源时间比采集时钟晚过 24 小时的条目不进入页面或 RSS，原始时间只记在健康记录里，不会改写成当前时间。

发布窗口最多 80 条。官方来源只要还有可发布的条目，就按来源时间至少保留最近 2 条；只有 1 条则保留那 1 条。没有用完的名额仍用来补满窗口。这是下限，不是每个来源的上限。归组看网址的主机和路径，不看来源名称怎么写：OpenAI、NVIDIA 技术博客、NIST、Claude 平台、Claude Code、Google DeepMind、Mistral、GitHub 变更日志，以及 Hugging Face 的 `/blog/huggingface/`。arXiv、Hugging Face 社区和 HF 每日论文不单列名额。退出窗口的条目记入过刊，不写回 `items.json`。已核实导入写入同一个窗口。

## 生财私人桥

私人连接器留在仓库外。它不能被 Actions 调用。连接器输出用 `import-raw` 只做本地去重，公开结果永远是 0 条。

已经单独核实的公开原文，写到 `main` 上的 `inbound/verified/<文件名>.json`。推送到这个路径会跑 `.github/workflows/accept-public.yml`：校验、写入 `src/data/published/`、构建并部署。这次导入不运行 `npm run collect`，所以不会把定时来源再抓一遍，也不会改写无关条目的 `updatedAt`。规范网址已经在已发布列表里的，跳过，并保留该行已经写上的字段（例如展示标题）。新的 origin 行补进同一窗口。每天 00:00 UTC 的 Publish 仍会完整采集。文件名只能是小写字母、数字、点或连字符，最长 61 个字符，并且以 `.json` 结尾。

公开文件只允许这些字段：

```json
{
  "kind": "verified-public-origins",
  "schemaVersion": 1,
  "items": [
    {
      "evidenceUrl": "https://x.com/<account>/status/<id>",
      "title": "新写的公开标题",
      "facts": ["新写的公开事实"],
      "sourceLabel": "Anthropic",
      "discoveredVia": "scys-private-bridge",
      "verified": true,
      "endorsement": false,
      "sourcePublishedAt": {
        "raw": "2026-11-18",
        "year": 2026,
        "month": 11,
        "day": 18,
        "time": null,
        "timezone": null,
        "certainty": "date-only"
      }
    }
  ]
}
```

`evidenceUrl` 只接受 https 规范主机上的稳定原文：`x.com` 状态帖、`blog.google` 至少两级路径，以及 OpenAI 的 `/index` 与 `/research`、DeepMind 的 `/blog`、Hugging Face 的 `/blog/<一篇>`（组织目录不接受）、`platform.claude.com` 与 `code.claude.com` 的 `/docs/en/`、Mistral 的 `/news`、arXiv 的 `/abs`、`www.nist.gov` 的新闻与活动、`www.anthropic.com` 的 `/news` 与 `/research`、`careersatdoordash.com` 与 `geohot.github.io` 的 `/blog/`。不接受其它 `github.io` 主机。`news.ycombinator.com` 只接受 `/item?id=` 加数字。短链、图片 CDN、其它查询串身份，以及会跳到另一台主机的地址，都不接受。`code.claude.com` 也是定时采集里 Claude Code 变更日志的主机；已核实原文仍只接受它的 `/docs/en/`。`geohot.github.io` 的 `/blog/` 最后一段可以带 `.html`，其它扩展名不接受。Hugging Face 的组织目录不在已核实名单里：定时采集会把 `/blog/huggingface/<一篇>` 标成官方，把其他组织标成「Hugging Face 社区」，但已核实交接不收这些地址。`verified` 必须是 true，`endorsement` 必须是 false。出现 `candidateId`、`summary`、`detail`、`opportunity`、`signals`、`tag`、`publishedAt` 或其它未列出的字段时，整份文件被拒绝，不会入库。连接器的 `MM-DD HH:mm` 不能当作公开日期。完整时间或仅日期必须来自公开原文本身。字段和时间的完整约定在 [docs/verified-public-handoff.md](docs/verified-public-handoff.md)。

```bash
npm run cli -- import-raw --input ./private/feed.json --private-out ./private/dedup.json --write
npm run accept-verified -- --input inbound/verified/2026-11-22.json --at 2026-11-22T11:20:00Z
```

## 工作流

- `.github/workflows/ci.yml`：pull request 和 `main` 上做检查、测试、构建、扫描和子路径冒烟。权限只有 `contents: read`。
- `.github/workflows/publish.yml`：每天 00:00 UTC（上海 08:00）和手动运行会完整采集、构建并部署。`main` 上的其它推送也会完整采集，但只改 `src/data/published/**` 或只改 `inbound/verified/**` 的推送不会。前者避免采集提交自己再次触发；后者交给 accept-public 导入并部署，不再全量重抓。同一次推送里只要还有别的文件，仍然完整采集。路径过滤若没有拦住，`scripts/publish-scope.mjs` 会再看一遍 diff；读不到 diff 时仍采集，避免漏掉该跑的全量。部署是后面的单独任务。`GITHUB_TOKEN` 只申请 `contents: write`、`pages: write` 和 `id-token: write`。
- `.github/workflows/accept-public.yml`：`main` 上 `inbound/verified/**` 的推送，或手动指定该目录里的一个文件。只导入已核实的公开原文，写入已发布数据，然后构建并部署。不运行 `npm run collect`，不调用生财接口。导入、写入和上传与部署分开。
- `.github/workflows/pages.yml`：只能手动运行。默认 base 是 `/ai-intel-site/`，默认站点源是 `https://wujiegrowth.github.io`。构建上传和部署分开。

部署失败时，在同一次运行里重跑失败的部署任务（Re-run failed jobs）。它使用上传任务记下的产物名称，不会重新采集或导入，也不会再上传一个同名产物。整次重跑会按新的尝试编号再上传，名称不同，因此不会和已有产物撞名。

三个会部署的工作流共用并发组 `pages`，进行中的运行不会被取消，以免上传被截断后部署看不到产物，或重跑时出现第二个同名产物。只推送 `inbound/verified/**` 不会启动 Publish，因此不会在这个组里再排一次全量采集。

## 边界

- 没有付费 API，没有账号注册，没有自定义域名。
- 搜索在已经生成的页面里完成，包括中文查询。空查询显示全部。
- RSS 只包含当前公开条目。来源时间不完整时不写 `pubDate`。
- 过刊只列出已经退出发布窗口、并且记在 `history.json` 里的标题和官方链接，不恢复详情页，也不写回 `items.json`。
- 会员内容、撤下条目和合成夹具不会进入公开列表。`src/data/fixtures/` 里的例子只给测试用。
