/** 读取前先看文件头，避免把压缩包或无关文件整份载入内存。 */
export type HeaderCheck = { ok: true } | { ok: false; message: string }

const startsWith = (b: Uint8Array, sig: number[]) => sig.every((v, i) => b[i] === v)

const ARCHIVES: [number[], string][] = [
  [[0x42, 0x5a, 0x68], 'bz2'],
  [[0x1f, 0x8b], 'gz'],
  [[0x28, 0xb5, 0x2f, 0xfd], 'zst'],
  [[0x50, 0x4b, 0x03, 0x04], 'zip'],
  [[0x52, 0x61, 0x72, 0x21], 'rar'],
  [[0x37, 0x7a, 0xbc, 0xaf], '7z'],
]

// "PBDEMS2\0"
const DEMO2 = [0x50, 0x42, 0x44, 0x45, 0x4d, 0x53, 0x32, 0x00]
// "HL2DEMO\0"
const DEMO1 = [0x48, 0x4c, 0x32, 0x44, 0x45, 0x4d, 0x4f, 0x00]

export const checkHeader = (head: Uint8Array): HeaderCheck => {
  if (startsWith(head, DEMO2)) return { ok: true }
  const archive = ARCHIVES.find(([sig]) => startsWith(head, sig))
  if (archive) return { ok: false, message: `这是 ${archive[1]} 压缩包，请先解压出 .dem 文件。` }
  if (startsWith(head, DEMO1)) return { ok: false, message: '这是旧版引擎的录像，只支持 CS2 录像。' }
  return { ok: false, message: '文件头不是 CS2 录像。' }
}
