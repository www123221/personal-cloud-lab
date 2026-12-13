# personal-cloud-lab

> 用一台 1 GB 内存的云主机，搭出一整套自托管个人生态：静态站点走边缘、数据库走免费 D1、重活交给定时脚本、常驻的只有一个几百 KB 的鉴权网关。

![license](https://img.shields.io/badge/license-MIT-blue)
![budget](https://img.shields.io/badge/内存占用-约%2050--160%20MB-brightgreen)
![cost](https://img.shields.io/badge/额外硬件成本-0-orange)

## 设计思路

小机器的瓶颈从来不是 CPU，而是**内存**和**出站流量**。所以整套系统按三条原则拆：

1. **能放边缘的绝不放主机**：公开页面与两个小游戏托管在 Cloudflare Pages，字节不经过这台机器；访问量与留言落在 D1，连数据库进程都省了。
2. **能定时跑的绝不常驻**：GitHub 宝藏雷达拆成「每天静默蓄水」和「每周五 AI 汇总」两个脚本，由 cron 拉起，跑完即退，常驻内存为 0。
3. **必须常驻的压到最小**：鉴权网关是一个 87 行的 Python 单文件，负责 cookie 校验、配置读写；AI 中转站用单二进制 + SQLite，并用 `MemoryMax=256M` 兜底。

结果是：**整机常驻内存约 50–160 MB**，剩余全部留给缓存和突发。

## 架构

```mermaid
flowchart LR
    U["手机 / 电脑<br/>Clash 分流"] -->|公开页面| CF["Cloudflare Pages<br/>静态站点 + Functions"]
    U -->|私密区域| NG["Nginx<br/>auth_request 网关"]

    CF --> D1[("Cloudflare D1<br/>PV / 留言")]
    CF -->|AI 周报用| AI["LLM API<br/>DeepSeek / Gemini"]

    NG --> AUTH["鉴权网关<br/>127.0.0.1:8790"]
    NG --> RADAR["雷达面板<br/>/room/radar.html"]
    NG --> API["New-API 中转<br/>127.0.0.1:3000"]

    API --> UP["上游模型<br/>OpenAI / DeepSeek / Gemini"]

    CRON["cron<br/>每天 07:30 / 周五 17:00"] --> FETCH["fetch_daily.py<br/>静默蓄水"]
    CRON --> WEEKLY["send_weekly.py<br/>AI 周报"]
    FETCH --> GH["GitHub Search API"]
    WEEKLY --> AI
    WEEKLY --> MAIL["SMTP 邮件"]
    RADAR -.->|读写配置| AUTH
    FETCH -.->|读配置| AUTH
```

### 数据流

```mermaid
sequenceDiagram
    participant U as 访客
    participant P as Cloudflare Pages
    participant F as Pages Functions
    participant D as D1
    U->>P: 打开主页
    P-->>U: 静态 HTML
    U->>F: POST /api/stats
    F->>D: UPDATE stats SET value = value + 1
    F-->>U: {"pv": N}
    U->>F: POST /api/messages
    F->>D: INSERT（长度与频率校验）
    F-->>U: {"ok": true}
```

## 目录结构

```
personal-cloud-lab/
├── mori-site/              # Cloudflare Pages 站点
│   ├── public/               # 静态页面（主页、/play/）
│   ├── functions/api/        # Pages Functions
│   │   ├── stats.js          #   PV 计数
│   │   └── messages.js       #   匿名留言（长度 + IP 频率限制）
│   ├── schema.sql            # D1 建表
│   └── wrangler.example.toml # 绑定示例（database_id 需自己填）
├── github-radar/             # GitHub 宝藏雷达
│   ├── fetch_daily.py        # 每天蓄水，不发信
│   ├── send_weekly.py        # 周五 AI 周报，--test 可手动测
│   ├── web/radar.html        # 勾选面板（放在鉴权网关后面）
│   ├── config.example.json   # 兴趣方向 / 自定义关键词
│   └── radar.env.example     # 邮箱与模型配置模板
└── infra/                    # 运维配置示例（全部脱敏）
    ├── nginx/                # 站点与中转站的反代示例
    ├── systemd/              # 内存受限的 New-API unit
    └── docker/               # 如果偏好容器：SQLite 单容器 compose
```

## 快速开始

### 1. 静态站点（Cloudflare Pages + D1）

```bash
cd mori-site
cp wrangler.example.toml wrangler.toml   # 填入你的 database_id
npx wrangler d1 create your-site-db
npx wrangler d1 execute your-site-db --remote --file=schema.sql
npx wrangler pages deploy public --project-name=your-site
```

### 2. GitHub 雷达（Linux + cron）

```bash
sudo mkdir -p /opt/github-radar /etc/github-radar
sudo cp fetch_daily.py send_weekly.py /opt/github-radar/
sudo cp radar.env.example /etc/github-radar/radar.env && sudo chmod 600 /etc/github-radar/radar.env
# 编辑 radar.env：填 SMTP 与模型 Key

# 每天 07:30 蓄水，每周五 17:00 发周报
( crontab -l 2>/dev/null; echo '30 7 * * * /usr/bin/python3 /opt/github-radar/fetch_daily.py' ) | crontab -
( crontab -l 2>/dev/null; echo '0 17 * * 5 /usr/bin/python3 /opt/github-radar/send_weekly.py' ) | crontab -

python3 /opt/github-radar/send_weekly.py --test   # 手动测试
```

### 3. AI 中转站（1 GB 机器友好）

```bash
# 二进制方式（推荐：不装 Docker，省 100+ MB）
wget -O /tmp/new-api https://github.com/QuantumNous/new-api/releases/latest/download/new-api
sudo install -m755 /tmp/new-api /opt/new-api/new-api
sudo cp infra/systemd/new-api.service.example /etc/systemd/system/new-api.service
sudo systemctl daemon-reload && sudo systemctl enable --now new-api

# 或容器方式
cd infra/docker && docker compose up -d
```

## 这一轮演进（2026-12）

系统跑起来之后，真正花时间的不是「加功能」，而是「减入口、减体积、减依赖」。这一轮做了四件事。

### 1. 四个入口合并成两个

原来对外有四个地址：裸 IP、主域名、记忆子域、作品站。访客和我自己都要记四套。

现在只留两个语义清晰的：

- **私域一个**：中转站、体检、云储存、书房、记忆全在同一域名下的路径里，裸 IP 只做 301；
- **公开一个**：作品站独立托管，不暴露主机地址。

记忆子域删掉后，证书少一张、续期少一次，`/brain/` 改为挂在主域名下。

### 2. 单文件站点拆成边缘资源

设计稿交付的是 16 MB 的自包含 HTML（图片视频全部 base64 内嵌）。直接上传也能跑，但首屏要等整包下载完。

现在按内容哈希拆成 1 段视频 + 22 张图：HTML 从 16 MB 降到 186 KB，重复素材自动去重，视频保持原字节、不重新编码。浏览器并行拉取、按需解码，首屏从「等 16 MB」变成「等几百 KB」。

顺带修了一个隐蔽的坑：原代码有「2.2 秒内视频没就绪就跳过开屏」的保底。素材内嵌时瞬间就绪，拆成网络文件后必然触发，于是开屏直接消失。改成等 `canplay` 再起跑，最多等 8 秒。

### 3. 字体自托管

页面用宋体 + 拉花字，原来引 Google Fonts。国内访客大概率连不上，会静默退回系统字体，设计就散了。

现在把 117 个 woff2（约 6.5 MB）全量落到自己的 `assets/fonts/`，CSS 改写成本地引用，保留 `unicode-range` 分片和 `font-display: swap`——浏览器仍然只下载页面实际用到的那几个字块，通常几百 KB。

### 4. 发布收敛成一条命令

```bash
sudo mori-publish "这次改了什么"
```

部署到 Pages、提交到私有仓库、推送 GitHub 三步合一。源目录既是部署目录也是 git 仓库，线上与仓库不会再分叉。

| 改动 | 前 | 后 |
|---|---|---|
| 对外入口 | 4 个 | 2 个（私域 / 公开） |
| 首页体积 | 16 MB | 186 KB + 按需资源 |
| 第三方依赖 | Google Fonts | 0 |
| 发版 | 手动三步 | 一条命令 |

## 资源实测

| 组件 | 常驻内存 | 说明 |
|---|---|---|
| Nginx + 鉴权网关 | ~25 MB | 单文件 Python，`http.server` |
| New-API（二进制 + SQLite） | 53–160 MB | `MemoryMax=256M` 硬限制 |
| 雷达脚本 | 0（跑完即退） | cron 触发 |
| Pages + D1 | 0 | 全在 Cloudflare 边缘 |

搬家前后的出站流量对比：公开页面迁到 Pages 后，服务器日出口从约 1.7 GB 降到 1 GB 以下，游戏与主页的流量彻底归零。

## 安全说明

- 所有密钥只存在服务器本地（`/etc/...`，`600 root`），仓库里只有 `.example` 模板。
- 私密区域在 Nginx **server 级**开启 `auth_request`，公开路径显式 `auth_request off`，避免漏放行。
- 留言板对同 IP 做 10 分钟 5 条限频，IP 只存哈希；页面渲染全部走 `textContent`，不拼 HTML。
- 本仓库经过脱敏：不含真实公网 IP、域名、D1 ID、令牌或邮箱授权码。

## License

MIT
