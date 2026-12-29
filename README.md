# RoundLab（暂名）

浏览器里的转枪练习与回放复盘。从回放里选一次死亡，算出当时准星与对手的角度差，在原创靶场里把同一个角度打十次，再回到原来的时间点。

热身、示例局复盘和本地录像导入都已接通。**录像解析还没有用真实录像核对过**，导入结果请先和游戏内回放比对方向。产品规划见 [docs/PRODUCT.md](docs/PRODUCT.md)，任务与验收见 [BUILD.md](BUILD.md)。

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

`pnpm check` 依次执行类型检查、单元测试、构建和端到端测试。自动化测不了的项目在[手测清单](docs/manual-test.md)。

## 目录

| 位置 | 内容 |
|---|---|
| `src/domain` | 角度、取样、计分、校准、训练状态机与数据 schema，纯 TypeScript，不接触 DOM |
| `src/trainer` | 指针锁定、three.js 渲染循环、训练画面 |
| `src/review` | 2D 回放绘制、回放位置与导入状态 |
| `src/example` | 程序合成的示例局 |
| `src/parser` | 录像适配层与导入 Worker。解析实验页只在开发服务器中出现 |
| `src/storage` | 本机设置与成绩摘要 |
| `tests`、`e2e` | 单元测试与浏览器测试 |
| `tools` | 本地转换工具 |
| `spike` | Node 版解析器的检查脚本 |

## 用本机录像做解析实验

录像只在本机读取，`.gitignore` 已排除 `.dem` 文件。

- 浏览器：`pnpm dev` 后打开 `#/lab`，选择未压缩的 `.dem`。
- Node：`pnpm spike:node -- /绝对路径/match.dem`。

两者输出的字段、耗时与内存不含玩家名和账号 ID，可以直接记入 [docs/spike.md](docs/spike.md)。

## 贡献

- 计算规则先写测试，再接页面。改动计分或命中规则时递增 `src/domain/score.ts` 里的 `RULES_VERSION`。
- 只提交自己创作或许可明确的内容。不要提交游戏地图、模型、贴图、音效、赛事录像或参考产品的素材。
- 不要在 Issue 或提交里附上原始录像、玩家身份或含本机路径的日志。

许可证尚未选定，规划建议代码用 MIT。选定前请先开 Issue 讨论再贡献代码。

本项目独立开发，与 Valve 及任何参考产品无隶属关系。
