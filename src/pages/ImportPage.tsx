export function ImportPage() {
  return (
    <div className="narrow">
      <h1>还不能读取真实录像</h1>
      <p>
        这个版本没有接通 CS2 录像解析，所以这里不放选择文件的按钮。接通之后，录像会在浏览器里直接读取，不会上传。
      </p>
      <p>现在可以用示例局走完整个流程：选一次死亡、拖动回放、练当时的角度。示例局的坐标全部由程序生成，不来自任何比赛。</p>
      <div className="row">
        <a className="button primary" href="#/replay">
          打开示例局
        </a>
        <a className="button" href="#/">
          回首页
        </a>
      </div>
      {import.meta.env.DEV && (
        <p className="hint">
          开发环境：<a href="#/lab">解析实验</a>可以用本机录像检查解析器字段与耗时。
        </p>
      )}
    </div>
  )
}
