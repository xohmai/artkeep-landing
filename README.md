# Artkeep Landing Page

Artkeep 官网落地页，纯静态站点（无需构建）。

线上地址：<https://xohmai.github.io/artkeep-landing/>

## 本地预览

在仓库根目录启动任意静态文件服务器即可：

```bash
python3 -m http.server 8000
```

然后打开 <http://localhost:8000>。

## 发布

推送到 `main` 分支后，GitHub Pages 会自动重新部署。

页面资源均使用相对路径，支持部署在子路径下。若以后更换自定义域名，需要同步修改 `index.html` 中的 `canonical`、`og:url`、`og:image` 绝对地址。

## 构建工具

`tools/` 目录下是图标、字体子集化和截图检查脚本，仅在本地开发时使用，不参与线上页面运行。
