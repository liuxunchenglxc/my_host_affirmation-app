# AFSP 前端

基于原生 JavaScript、CSS 与 Deno 原生 bundler 的轻量前端。

## 开发与构建

```bash
deno task check
deno task build
deno task start
```

`deno task build` 会先清理旧的 `dist/`，再以 `src/index.html` 为入口调用 Deno 原生 `deno bundle`，目标平台为浏览器并启用 minify。`src/main.js` 通过 `import "./styles.css"` 引入样式；HTML 入口负责引用 JS，Deno 会自动打包 JS/CSS、生成带内容哈希的资源文件，并改写 `dist/index.html`。

默认端口为 `8680`，可通过 `PORT` 环境变量调整。前端 API 默认请求同源 `/afsp-api/`。

## 目录

- `src/`：前端源码
- `main.ts`：Deno 静态文件服务器
- `build.ts`：清理旧产物并调用 Deno 原生 bundler
- `deno.json`：任务配置
- `dist/`：构建产物，由 `deno task build` 自动生成，不纳入源码包
