# Artkeep 静态官网

仓库根目录就是官网，包含产品介绍、使用指南和订单导出示例。可以直接作为静态站点发布，也可以部署在子路径下。页面使用相对链接，不需要 Artkeep 服务或构建步骤。

## 本地预览

在仓库根目录运行以下命令。

```sh
python3 -m http.server 8800 --bind 127.0.0.1
```

打开 [首页](http://127.0.0.1:8800/) 或 [快速开始](http://127.0.0.1:8800/docs/)。静态服务器应为 `.mjs` 返回 JavaScript 的 MIME 类型。

## 维护

- 编辑 `index.html` 和 `docs/index.html` 修改正文，主题和布局在 `styles.css` 和 `docs/docs.css`。导航使用文档片段，示例链接为 `docs/#orders`。
- `headline.mjs` 从首页 `#headline` 的文字采样，用 WebGL 点精灵绘制标题。调整斥力范围时修改顶点着色器中的 `sigma`，尾迹时长由 `DECAY_MS` 控制。关闭 WebGL 或开启减少动态效果后，应能看到原始标题。
- `site.mjs` 管理导航、复制、主题和截图预览。`setup.mjs` 校验用户填写的站点地址，生成 AI 和 CLI 命令。不要用官网地址作为登录地址。修改默认提示或命令时同步更新静态正文。
- `assets/upload*.webp` 来自本地空白测试站点。`examples/order-export/` 包含案例截图和可下载的演示文件。换图时一起检查文档中的工件 ID、明暗主题、手机比例以及示例包内容。
- 在本目录执行 `node --test tests/*.test.mjs` 检查站内链接和接入命令。

## 兼容链接

早期版本的产品文档引用了 `assets/projects-api.zip`，示例源文件位于 `assets/projects-api/`。保留该下载地址和旧文档入口，避免已有链接失效。
