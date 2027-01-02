# 本地开发

简流歌词工具是面向唱歌直播的歌词美化工具，主打多赛道主题歌词皮肤与专属吸睛歌词效果。本文档说明源码运行、开发自检与改动约定；安装包构建与发布工具由维护者本地维护，不随仓库分发。

## 1. 环境要求

- Windows 10/11 x64；Python 3.12。
- Microsoft Edge WebView2 Runtime。
- 酷狗音乐 / 网易云音乐 / QQ 音乐 / 汽水音乐 / 酷我音乐 / 全民K歌，用于播放器与歌词联调。
- Node.js 仅用于可选的 `node --check` JS 语法检查，不是运行依赖。

本项目使用 pywebview + 原生 HTML/CSS/JavaScript，不使用 npm、React、Vue、Vite 或 Webpack。不要把用户配置、日志或歌词缓存写入源码目录或安装目录。

## 2. 安装与运行

在仓库根目录执行：

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
# 需要 ruff 等开发检查工具时再装
python -m pip install -r requirements-dev.txt
python src\app.py
```

正常开发只启动控制台；worker 由控制台自动拉起，浮窗由“开启歌词窗口”按钮拉起。不要单独重复启动浮窗，否则可能产生多个实例。

运行数据和日志位于：

```text
%LOCALAPPDATA%\TiktokLiveBroadcast-PersonalizedLyricsTool\Standard
```

排查问题先查看 `state.json`、`worker.err.log`、`overlay.err.log` 和控制台日志。结论应区分“代码已确认”“实际运行已验证”和“尚待验证”。

## 3. 自检

修改前端 JavaScript 后，如本机有 Node.js，执行：

```powershell
node --check src\frontend\js\shared.js
node --check src\frontend\js\console.js
node --check src\frontend\js\overlay.js
```

修改 Python 后可执行 `python -m ruff check src`（先装 `requirements-dev.txt`）。静态检查不能替代歌词、窗口和直播伴侣捕获的人工回归。

## 4. 构建与发布

安装包构建、COS 上传与版本发布由维护者在本地发版工具中完成，相关脚本不随本仓库分发。公开仓库需要遵守的约定：

- `src/_version.py` 中的 `VERSION` 是版本号唯一来源（程序显示与 `pyproject.toml` 动态元数据都读它）；
- 新增皮肤与资源放在 `src/frontend/` 下即可随打包整体进入安装包，无需改构建脚本；
- 不要手工改 README 的版本号与皮肤名单（发布流程会回写）。

自动化只覆盖能验证的部分；静态检查不能替代真实播放器与直播伴侣捕获的人工回归。

## 5. 改动约定

- Python 文件保留 `# -*- coding: utf-8 -*-`，优先标准库，不新增运行时依赖。
- 保持控制台 300ms、浮窗 100ms 轮询及重入保护，不重复注册定时器或事件监听。
- 配置默认值、校验、派生规则集中在 `core/config.py`；文件读写集中在 `core/ipc.py`。
- 播放器差异放在 `players.py`，歌词时间轴和显示层断句不得互相修改数据。
- 歌词线路统一为「自定义歌词目录 → 本播放器本地缓存 → `players.py` 登记的在线来源 → lrclib」。
  在线来源默认是本播放器自己的接口；全民K歌没有自己的在线接口，未命中本地 QRC 时登记为酷狗 / QQ / 网易云，这是唯一例外，不要在 `provider.py` 再写 `if player == ...`。
  自定义目录（`config.local_lyric_dir`，全播放器共用）统一走 `lyrics/custom_dir.py`，不要在各处另拼路径。
- 前端资源使用相对路径，shared 文件先于页面专属文件加载。
- 小步修改、独立验证；不做与任务无关的架构重写、视觉调整或兼容别名。

## 6. 新增动效皮肤

皮肤维护源位于 `frontend/skins-src/<数据库 skin_id>/`，遵循 [皮肤开发标准](skin-development.md)。`effect.json` 只保留 SDK 页面参数，不再写 `id`；名称、作者、风格、标记和权限全部在 WordPress 后台维护。开发后用 `studio wp jls import-skins` 打包入库；普通皮肤不进入安装包，只有后台 `export-fallbacks` 导出的两套兜底 ZIP 随客户端发布。`skin.js` 仍通过 `window.JL_SKIN` 接入唯一 SDK。
接口字段与验证工具的权威说明见 `src/frontend/motion/README.md`。

## macOS 浏览器联调

在 `frontend/` 执行 `python3 dev/browser.py`，打开 [本机控制台](http://127.0.0.1:8877/)。直接打开 HTML 仍为离线预览。服务仅监听本机，按 Ctrl+C 停止。启动时检查终端打印的服务地址，默认连接生产环境，也支持通过 `JLS_API_BASE_URL` 指定 HTTPS 测试接口根地址。

- 在“关于”页使用测试码。确认后会真实激活，可能开始计时并占用设备名额。点击“刷新状态”同步会员权益，在“版式与动效”中查看商城和皮肤权限。播放器与歌词为模拟数据，安装皮肤、捕获和更新需在 Windows 测试。
- 联调设备标识和商城缓存在 `DATA_DIR/browser-preview/`，与桌面客户端隔离。该服务的所有本机标签页共享授权状态。令牌及激活码仅在服务内存中保存，停止后需重新输入。移除本地凭据或停止服务均不会释放绑定，释放名额需在后台解绑。
