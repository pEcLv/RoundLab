# 参与贡献

## 开始之前

- 新功能先开 Issue 说明要解决的问题。产品范围见 [docs/PRODUCT.md](docs/PRODUCT.md)，验收标准见 [BUILD.md](BUILD.md)。
- 不接受实时对局辅助、读取游戏进程或模拟鼠标操作的功能。

## 提交代码

1. `pnpm install`，按根 README 运行。
2. 计算规则先写单元测试，再接页面。改动计分或命中规则时递增 `src/domain/score.ts` 里的 `RULES_VERSION`，旧成绩才不会和新成绩混比。
3. 提交前运行 `pnpm check`。改动鼠标输入时再运行 `pnpm test:input`。
4. 说明改了什么、怎么测的、哪些没测到。

## 内容与隐私

- 代码以 MIT 许可提交。原创挑战数据可以注明 CC0。
- 每项素材写明作者、出处、版本、许可、修改和署名，并更新 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- 不要提交游戏地图、模型、贴图、音效、皮肤、赛事录像或参考产品的素材。
- 不要在 Issue、提交或截图里附上原始录像、玩家名、账号 ID 或含本机路径的日志。
