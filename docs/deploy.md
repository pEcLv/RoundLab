# 自行部署

构建结果是纯静态文件，没有后端。

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm check:dist   # 确认产物没有录像、私有样本、本机路径或站外资源
```

把 `dist/` 里的全部文件放到任意静态托管即可。

- 资源用相对路径，页面用 hash 路由，可以放在子路径下，刷新也不需要重写规则。
- 必须使用 HTTPS 或 localhost，否则浏览器不提供鼠标锁定。
- `.wasm` 应以 `application/wasm` 返回。类型不对时仍可运行，只是载入稍慢。
- 不需要跨源隔离响应头。
- 内容安全策略已写进 HTML。`frame-ancestors` 不能用这种方式设置，想禁止被嵌入时在服务器加响应头 `Content-Security-Policy: frame-ancestors 'none'`。
- `assets/` 下的文件名带内容哈希，可以长期缓存。`index.html` 不要长期缓存。

首次公开发布前，请确认项目名可用、版权署名正确，并补齐 [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) 中注明的缺项。
