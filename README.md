# Artkeep Landing Page

Artkeep 官网与文档，纯静态站点。预览和部署可直接使用仓库内的文件。

[线上站点](https://xohmai.github.io/artkeep-landing/) · [使用指南](./docs/index.html) · [CLI 与 MCP 速查](./docs/reference.html) · [部署与运维](./docs/operations.html)

## 本地预览

在仓库根目录启动本地静态文件服务器。

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

打开 <http://127.0.0.1:8000/>。格式预览在 [首页](http://127.0.0.1:8000/#formats)，文档在 [文档中心](http://127.0.0.1:8000/docs/)。

## 同步官网文档

文档正文来自 Artkeep 产品仓库。更新 Markdown 或首页共用图标后，在官网根目录运行以下命令，传入已执行 `pnpm install` 的产品仓库根目录。建议使用 Node.js 24。

```bash
node tools/build-docs.mjs /path/to/artkeep
```

脚本使用产品 Web 端的 React Markdown 和 GFM 依赖，生成中英文指南、命令速查、Skill、部署运维和英文 CLI 指南。生成的 HTML 随站点一起保存。目录、锚点和正文链接由脚本生成，样式与交互分别维护在 `docs/docs.css` 和 `docs/docs.js`。正文变化后，按下方说明更新字体子集。文档专用的补充字形只在文档页加载。

## 更新评审示例

网站和主仓库指南共用虚构接口 `GET /v1/projects`。首次发布的两个文件保存在 [示例目录](./assets/projects-api/)。更新后从仓库根目录重新打包，检查 ZIP 里只有初稿和第一页响应。

```bash
(
  cd assets
  zip -X -FS projects-api.zip projects-api/api.md projects-api/examples/first.json
  unzip -l projects-api.zip
)
```

在独立测试实例发布解压后的目录，指定 `api.md` 为主文件。让另一名成员在 v1 留言。使用 MCP 读取评论、保留第一页响应并在完整目录里加入末页示例，带上基线发布 v2。原链接应打开 v2，评论旁的 v1 应能回到初稿。文件对比预期为修改 1、新增 1、未变 1、删除 0。

用同一份工件截取 `api-v1`、`api-review`、`api-response` 和 `api-v2` 四张 WebP，同时提供 `-focus` 局部图，分别突出文件列表、原评论、末页 JSON、两个版本的留言。更新 Markdown 格式预览、文件对比结果和分享面板。检查画面不含真实账号、密钥、链接口令或未授权的业务数据。

格式预览沿用真实产品截图，浏览器根据截图比例裁去顶部工具栏。替换 `app-g-*` 时一起核对首页取景和弹窗全图。Markdown 与 CSV 的 `-alt` 对应原文，Excel 对应「字段约定」，Markdown 的 `-mobile` 使用窄屏实拍。

## 发布

推送到 `main` 分支后，GitHub Pages 会自动重新部署。

页面资源均使用相对路径，支持部署在子路径下。若以后更换自定义域名，需要同步修改 `index.html` 中的 `canonical`、`og:url`、`og:image` 绝对地址。

## 构建工具

`tools/` 中的脚本仅在开发时运行。下例使用 Node.js 24，在临时目录安装依赖。准备 Google Fonts 的 Noto Sans SC、Noto Serif SC 和 JetBrains Mono 可变字体，分别以 `NotoSansSC-VF.ttf`、`NotoSerifSC-VF.ttf`、`JetBrainsMono-VF.ttf` 命名，放在 `FONT_DIR` 指向的目录中。对应许可见 [OFL](./assets/fonts/OFL.txt)。

```bash
dev=$(mktemp -d)
npm install --prefix "$dev" lucide-static@1.92.0 subset-font@2.10.0 fontkit@3.1.1 puppeteer-core@26.2.0
export MODULES_DIR="$dev/node_modules"
node tools/build-icons.mjs "$MODULES_DIR/lucide-static/icons"
node tools/build-fonts.mjs "${FONT_DIR:?请先设置字体源目录}"
node tools/shoot.mjs "$dev/shots"
```

截图脚本默认使用 macOS 上的 Google Chrome。其他环境可将 Chrome 可执行文件路径作为第二个参数传入。

## 发布前检查

- 核对产品版本、`artkeep --help`、MCP 工具和两份指南的参数，复跑 v1 到 v2 的例子，确认新文档链接和示例包可访问。
- 修改文案或图标后重建相应资源。字体脚本检查汉字覆盖，截图脚本检查桌面、平板、手机的深浅主题、动效、格式切换、文档导航与章节高亮、键盘与触控交互、复制内容、截图和 ZIP 下载。
- 检查手机局部图和全图、禁用 JavaScript 后的导航，以及页面在 GitHub Pages 子路径下的相对地址。确认管理员权限、外链撤回与完整快照的说明仍与产品行为一致。
