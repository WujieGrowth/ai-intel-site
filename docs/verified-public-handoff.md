# 已核实公开原文的数据交接

这个文件只描述数据。私人连接器留在仓库外的主机上，按工作日白天的节奏整理候选。GitHub Actions 不调用它，也不保存会员正文、会员摘要或 `candidateId`。

本仓库接受的是已经单独核实过的公开原文。校验通过后，只把一个 JSON 文件提交到 `main` 的 `inbound/verified/`。`accept-public` 会导入、构建并部署，不运行全量 `npm run collect`。每天 00:00 UTC 的 Publish 仍完整采集定时来源。导入时，规范网址已经在 `items.json` 里的条目会跳过，不改那一行已写字段，也不改其它来源行的 `updatedAt`。新的 origin 行补进现有窗口。这次写入和定时采集共用同一个最多 80 条的窗口；官方来源有可发布条目时至少保留最近 2 条。

## 路径

- 仓库：`https://github.com/WujieGrowth/ai-intel-site`
- 分支：`main`
- 文件：`inbound/verified/<名字>.json`
- 文件名：`^[a-z0-9][a-z0-9.-]{0,60}\.json$`

## 允许的 JSON

顶层只能有 `kind`、`schemaVersion`、`items`。

每条只能有这些键：`evidenceUrl`、`title`、`facts`、`sourceLabel`、`discoveredVia`、`verified`、`endorsement`、`sourcePublishedAt`。

`sourcePublishedAt` 只能有：`raw`、`year`、`month`、`day`、`time`、`timezone`、`certainty`。

固定值：

- `kind` 是 `verified-public-origins`
- `schemaVersion` 是 `1`
- `discoveredVia` 是 `scys-private-bridge`
- `verified` 是 `true`
- `endorsement` 是 `false`
- `evidenceUrl` 只接受下面「原文网址」里的 https 规范主机和路径

出现 `candidateId`、`summary`、`detail`、`opportunity`、`signals`、`tag`、`publishedAt`、`memberSummary` 或其他未列出的键时，整份文件拒绝。

## 时间

`certainty` 只允许 `complete`、`date-only`、`year-missing`、`time-unknown`、`unknown`。

- `complete`：年月日、`HH:mm`、时区都有。时区是 `Z`、`UTC` 或 `+08:00` 这种形式。
- `date-only`：有年月日，`time` 和 `timezone` 都是 `null`。
- `year-missing`：`year` 是 `null`，同时 `raw`、月或日至少有一个。
- `time-unknown`：有年月日，`time` 是 `null`。
- `unknown`：年月日、时刻、时区都是 `null`。

连接器里的 `MM-DD HH:mm` 没有年份，不能写成公开日期。不要补年份，也不要把未知时刻写成 `00:00`。

`title` 4 到 180 字。`facts` 1 到 4 条，每条至少 4 字。`sourceLabel` 2 到 80 字。单文件最多 20 条，文件不超过 64 KB。

## 原文网址

`evidenceUrl` 必须是 https，不能带账号密码，也不能指向本机、内网或非 443 端口。主机按字面相等，没有通配符，也不自动加减 `www`。GitHub Actions 不请求这些网址，也不跟随跳转。会跳到另一台主机的地址一律拒绝，例如 `anthropic.com`、`nist.gov`、`www.openai.com`、`www.arxiv.org`。短链（`t.co`、`bit.ly`）和图片 CDN（`googleusercontent.com` 一类）不在名单里。

比较前把主机改成小写，去掉路径末尾斜杠，去掉 `utm_*`、`fbclid`、`gclid`、`mc_cid`、`mc_eid`。去掉之后，除了 Hacker News 的 `/item?id=`，查询串里如果还有参数，整条拒绝。其它主机不用查询串区分原文。片段只保留 `#note-one` 这种小节编号，别的片段拒绝。Hacker News 讨论页不保留片段。

路径段是字母或数字开头，后面只含字母、数字和连字符，至少两个字符。例外只有 X 的账号（可以有下划线）、arXiv 编号（一个点，可选 `v` 加版本），以及 `geohot.github.io` 上 `/blog/` 的最后一段可以在同样的名字后加 `.html`。编码过的斜线、反斜线和 `.` / `..` 段拒绝。`.xml`、`.css` 这类其它扩展名拒绝。

- `x.com`：`/<账号>/status/<5 到 20 位数字>`。账号 2 到 15 个字符，可以有下划线
- `blog.google`：至少两级路径
- `openai.com`：`/index/<一篇>` 或 `/research/<一篇>`。客户案例、`/business/learn` 和 `/ads/` 不接受。这和定时采集留下的官方帖是同一类页面
- `deepmind.google`：`/blog/<一篇>`
- `huggingface.co`：本交接只接受 `/blog/<一篇>`。定时采集把 `/blog/<一篇>` 和 `/blog/huggingface/<一篇>` 标为 Hugging Face；其他 `/blog/<组织>/<一篇>` 标为「Hugging Face 社区」。组织目录（包括 `huggingface`）不作为已核实原文接受
- `platform.claude.com`：`/docs/en/` 下至少再有一级。定时采集已经使用这个文档主机
- `code.claude.com`：已核实原文仍只接受 `/docs/en/` 下至少再有一级。定时采集已经抓取这个主机上的 Claude Code 变更日志，本交接不把那份供稿当成引用名单的放宽
- `mistral.ai`：`/news/<一篇>`
- `arxiv.org`：`/abs/<编号>`，例如 `2611.00001` 或 `2611.00001v1`。不接受 PDF、`export.arxiv.org`，也不接受带查询串的接口地址
- `www.nist.gov`：`/news-events/news/<四位年>/<两位月>/<一篇>` 或把 `news` 换成 `events`。定时采集使用的就是这个主机
- `www.anthropic.com`：`/news/<一篇>` 或 `/research/<一篇>`。`/research/team/` 这类多级目录不接受。Claude 平台发布说明不是 Anthropic 的全部新闻，所以新闻和研究页只用这个窄路径
- `careersatdoordash.com`：`/blog/` 下至少再有一级。`/blog` 本身不接受。采集任务不抓这个博客，这里只允许已核实的引用。不接受 `www.careersatdoordash.com`
- `geohot.github.io`：同样只接受 `/blog/` 下至少再有一级。最后一段可以带 `.html`，例如 `/blog/jekyll/update/<四位年>/<两位月>/<两位日>/<一篇>.html`。只这一台主机
- `news.ycombinator.com`：只接受 `/item?id=<数字>`。数字是 1 到 16 位，不以 0 开头。规范结果是 `https://news.ycombinator.com/item?id=<数字>`。`www.news.ycombinator.com` 不是这个站点的主机，不接受。`/newest`、`/user`、`/from`、`/submit` 以及 `id` 以外的参数（包括 `goto`）不接受。片段不接受，`http` 不接受。采集任务不抓这个站点

`deepmind.google` 和 `blog.google` 是不同网址，不能因为都提到 Google 就合成一条。`arxiv.org` 和 `export.arxiv.org`、`www.nist.gov` 和 `nist.gov`、`www.anthropic.com` 和 `anthropic.com` 也一样。`geohot.github.io` 不能扩大成所有 `github.io`。`rjcorwin.github.io` 和其他未列出的主机都不接受。有官方文章主机时，`evidenceUrl` 仍用那篇文章，入库后的 `sourceUrl` 也是这篇文章。讨论或证据链接本身是 Hacker News 帖时，`evidenceUrl` 可以是上面的 `/item?id=`，入库后的 `sourceUrl` 就是这条讨论。事实句可以提到 HN。

## 和已有记录比较

如果规范后的 `evidenceUrl` 已经出现在 `src/data/published/items.json` 或任一 `inbound/verified/*.json` 的 `sourceUrl` / `evidenceUrl` 里，就不要再提交这一条。全部都已存在时，不要做空提交。工作流若再次读到同一规范网址，会跳过该条，而不是再插一行。

## 命令

只校验，不写站点：

```bash
npm run accept-verified -- --input inbound/verified/2026-11-22.json --at 2026-11-22T12:00:00Z
```

`--at` 是接收时间，格式 `YYYY-MM-DDTHH:mm:ssZ`。它不是来源时间。

未来的数据交接只新增 `inbound/verified/` 下的文件，然后 `git push origin main`。不要改采集代码，不要调用生财接口，也不要把会员原文写进仓库。
