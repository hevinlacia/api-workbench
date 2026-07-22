# API Workbench

一个个人版 Postman-lite 网页工具：粘贴 cURL 后提取 method / URL / headers / body，允许编辑请求信息，并通过本地 Rust 后端触发接口。

## 技术栈

- 后端：Rust + Axum + Reqwest + Tokio
- 前端：TypeScript + React + Vite + Tailwind CSS + lucide-react
- 访问方式：本地网页端，Vite 代理 `/api` 到 Rust 后端

## 当前功能

- 粘贴 cURL 并提取 URL、Method、Headers、Body
- 修改请求地址、请求头、请求体、超时时间
- 本地 Rust 代理触发 HTTP/HTTPS 接口，避免浏览器 CORS 限制
- 展示响应状态码、耗时、大小、响应头和响应体
- JSON 请求体/响应体格式化

## 启动

终端 1：启动后端

```bash
cd backend
cargo run
```

终端 2：启动前端

```bash
cd frontend
npm install
npm run dev
```

打开 Vite 输出的本地地址，默认请求代理到 `http://127.0.0.1:8787`。

## 目录

```text
api-workbench/
├── backend/   # Rust API proxy
└── frontend/  # React web client
```

## 后续可扩展

- 请求历史与收藏夹
- 环境变量和多环境切换
- Cookie Jar / 自动鉴权
- Collection 导入导出
- Monaco Editor 替换 textarea
- 响应断言与简单测试脚本
