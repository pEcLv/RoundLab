# RoundLab（暂名）

浏览器里的转枪练习与回放复盘。从回放里选一次死亡，算出当时准星与对手的角度差，在原创靶场里把同一个角度打十次，再回到原来的时间点。

热身、示例局复盘和本地录像导入都已接通。**录像解析还没有用真实录像核对过**，导入结果请先和游戏内回放比对方向。成绩存在本机，角度可以导出成匿名的挑战文件给别人练。

## 运行

需要 Node.js 22.12 以上和 pnpm 10。

```sh
pnpm install
pnpm dev        # 开发服务器，按终端给出的地址打开
pnpm build      # 类型检查并输出静态文件到 dist/
pnpm preview    # 本地查看构建结果
```

训练需要桌面版 Chrome 或 Edge 和鼠标。手机可以看示例局回放。

## 本地转换工具

浏览器读不了某份录像时，可以在电脑上转成回放文件，再到「复盘本地录像」里选择它。这个工具用的解析器比浏览器里的新。

```sh
pnpm build:tools
pnpm convert /绝对路径/match.dem                       # 列出玩家
pnpm convert /绝对路径/match.dem --player 3 --out my.replay.json
```

输出不含玩家名和账号 ID，但含地图名、回合与坐标，请自行决定是否转发。

## 测试

```sh
pnpm typecheck
pnpm test                              # 领域模块单元测试
pnpm exec playwright install chromium  # 首次运行端到端测试前
pnpm build && pnpm test:e2e            # 端到端测试，跑的是构建结果
pnpm test:input                        # 会打开窗口，检查真实鼠标位移
```

`pnpm check` 依次执行类型检查、单元测试、构建、产物检查和端到端测试，GitHub Actions 会在每个 PR 上做同样的检查。自动化测不了的项目在[手测清单](docs/manual-test.md)。

## 目录

| 位置 | 内容 |
|---|---|
| `src/domain` | 角度、取样、计分、校准、训练状态机与数据 schema，纯 TypeScript，不接触 DOM |
| `src/trainer` | 指针锁定、three.js 渲染循环、训练画面 |
| `src/review` | 2D 回放绘制、回放位置与导入状态 |
| `src/example` | 程序合成的示例局 |
| `src/parser` | 录像适配层与导入 Worker。解析实验页只在开发服务器中出现 |
| `src/storage` | 本机设置与成绩历史 |
| `tests`、`e2e` | 单元测试与浏览器测试 |
| `tools` | 本地转换工具 |
| `spike` | Node 版解析器的检查脚本 |

## 用本机录像做解析实验

录像只在本机读取，`.gitignore` 已排除 `.dem` 文件。

- 浏览器：`pnpm dev` 后打开 `#/lab`，选择未压缩的 `.dem`。
- Node：`pnpm spike:node -- /绝对路径/match.dem`。

两者输出的字段、耗时与内存不含玩家名和账号 ID，可以直接记入 [docs/spike.md](docs/spike.md)。

## 贡献

流程与内容要求见 [CONTRIBUTING.md](CONTRIBUTING.md)。计算规则先写测试，不要提交游戏素材、录像或玩家身份。

## 文档

- [支持范围与已知限制](docs/support.md)
- [隐私说明](docs/privacy.md)
- [自行部署](docs/deploy.md)
- [产品规划](docs/PRODUCT.md)、[任务与验收](BUILD.md)
- 交付记录：[M0 实验](docs/spike.md)、[M1](docs/m1-report.md)、[M2](docs/m2-report.md)、[M3](docs/m3-report.md)

## 许可

代码使用 [MIT 许可](LICENSE)，第三方组件见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

本项目独立开发，与 Valve 及任何参考产品无隶属关系。
