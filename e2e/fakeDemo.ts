/** 手写的最小录像外壳：只有文件头消息，没有任何比赛数据。用于检查解析链路，不能证明解析可用。 */
const varint = (n: number): number[] => {
  const out: number[] = []
  let v = n >>> 0
  while (v > 127) {
    out.push((v & 127) | 128)
    v >>>= 7
  }
  return [...out, v]
}
const text = (field: number, s: string): number[] => {
  const b = [...new TextEncoder().encode(s)]
  return [(field << 3) | 2, ...varint(b.length), ...b]
}
const command = (cmd: number, body: number[]) => [...varint(cmd), ...varint(0), ...varint(body.length), ...body]

export const fakeDemo = (paddingBytes = 0): Buffer => {
  const header = [...text(1, 'PBDEMS2'), 2 << 3, 1, ...text(5, 'synthetic_header_only')]
  const head = Buffer.from([...new TextEncoder().encode('PBDEMS2'), 0, 0, 0, 0, 0, 0, 0, 0, 0, ...command(1, header)])
  // CDemoStop，解析器读到这里应当停下；填充只用来撑大文件。
  return Buffer.concat([head, Buffer.from(command(0, [])), Buffer.alloc(paddingBytes)])
}
