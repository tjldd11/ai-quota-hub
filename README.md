# AI Quota Hub

统一的 **AI 订阅模型额度监控方案**：在 NAS 上运行一个零外部依赖的轻量 Docker 服务，同时驱动：

1. **NAS 自建 HTML 主页卡片**（支持 `<ai-quota-widget>` Web Component 原生嵌入 & `<iframe>` 透明卡片两种方式）
2. **原生安卓桌面小组件 App**（支持 4×2 可滚动模型列表 + 2×2 精简预警卡，带后台自动同步和一键手动刷新）

---

## 目录结构

```text
ai-quota-hub/
├── docker-compose.yml       # NAS 一键部署编排
├── server/                  # 零依赖 Node.js 22 后端 + 管理后台 + NAS 嵌入式组件
│   ├── Dockerfile
│   ├── src/
│   │   ├── server.js        # REST API、静态服务、可选 API_TOKEN 鉴权
│   │   ├── providers.js     # 各订阅平台额度拉取适配器
│   │   └── store.js         # JSON 持久化与密钥脱敏
│   └── public/
│       ├── index.html       # Web 管理后台
│       ├── widget.html      # iframe 嵌入式卡片页面
│       ├── embed.js         # <ai-quota-widget> Web Component
│       └── demo-nas.html    # NAS 主页嵌入示例
└── android/                 # 原生安卓 App + 桌面小组件源码（Kotlin）
    └── app/build/outputs/apk/debug/app-debug.apk
```

---

## 一、NAS 部署（Docker）

1. 将本目录拷贝到 NAS（如群晖 / 飞牛 fnOS / Unraid / 威联通），进入 `ai-quota-hub` 目录：

```bash
docker compose up -d --build
```

2. 浏览器访问管理后台：`http://<你的NAS_IP>:8787`
   - 首次启动会自动加载演示数据（Antigravity、Claude、Cursor、GitHub Copilot、ChatGPT/Codex），你可以直接在后台点击每个卡片的 **配置** 按钮填入真实凭证并取消勾选「使用演示数据」。
   - 如需外网暴露，建议在 `docker-compose.yml` 中取消注释 `API_TOKEN=你的密钥` 并配合反向代理 HTTPS 使用。

---

## 二、各订阅平台接入说明

| 平台 | 接入方式 | 说明 |
| :--- | :--- | :--- |
| **GitHub Copilot** | GitHub Token (`gho_` / PAT) | 自动请求 `/copilot_internal/user` 获取 Premium Requests 剩余次数与重置日期 |
| **Cursor** | `WorkosCursorSessionToken` Cookie | 自动从 Cookie 提取 User ID 并查询 Fast Requests 剩余次数与周期 |
| **Claude Pro/Max** | OAuth Access Token | 自动查询 5 小时窗口与 7 天窗口剩余百分比及重置时间 |
| **ChatGPT / Codex** | Access Token | 自动查询主/次限流窗口剩余百分比与重置时间 |
| **Antigravity / 其他订阅** | 手动追踪 或 Webhook 上报 | 支持自动按 5h / 日 / 周 / 月重置，也支持通过 `POST /api/push/<id>` 推送最新剩余额度 |
| **通用自定义 JSON API** | 自定义 URL + Header + 字段路径 | 可灵活扩展任意新模型或中转站 |

### Webhook 自动上报示例（如配合本机脚本 / 快捷指令）

```bash
curl -X POST http://<NAS_IP>:8787/api/push/antigravity \
  -H "Content-Type: application/json" \
  -H "X-API-Token: <可选Token>" \
  -d '{"remainingPercent": 78, "secondaryLabel": "5h 窗口正常"}'
```

---

## 三、加载到你的 NAS 自建 HTML 主页

### 方式 1：Web Component（推荐，无缝融入主页）

在你的 NAS 主页 HTML 中加入两行代码：

```html
<script src="http://<NAS_IP>:8787/embed.js" defer></script>
<ai-quota-widget src="http://<NAS_IP>:8787" theme="auto" cols="2" refresh="60"></ai-quota-widget>
```

可用属性：`theme="auto|dark|light"`、`cols="1|2|3|4"`、`refresh="60"`（秒）、`token="可选API_TOKEN"`、`title="自定义标题"`。

### 方式 2：iframe 透明卡片（零样式冲突）

```html
<iframe
  src="http://<NAS_IP>:8787/widget?theme=auto&bg=transparent&cols=2&refresh=60"
  style="width:100%;height:320px;border:0;border-radius:16px;"
  loading="lazy">
</iframe>
```

也可直接访问 `http://<NAS_IP>:8787/demo-nas.html` 查看两种嵌入效果的实时预览。

---

## 四、安卓桌面小组件安装与使用

1. 将编译好的 APK 传到安卓手机并安装：
   `android/app/build/outputs/apk/debug/app-debug.apk`
2. 打开 **AI 模型额度** App：
   - 填写 NAS 后端地址（例如 `http://192.168.1.100:8787`）
   - 若服务端启用了 `API_TOKEN`，填入对应 Token
   - 选择后台自动刷新间隔（15 / 30 / 60 / 120 分钟），点击 **保存并立即同步**
3. 点击页面内的 **添加 4×2 列表组件** 或 **添加 2×2 精简组件**（或长按桌面空白处 → 添加小组件 → 找到「AI 模型额度」）。
4. 小组件右上角自带 **刷新** 按钮，随时一键拉取最新额度；颜色按剩余比例自动提示（绿色 ≥50%，黄色 20–49%，红色 <20%）。
