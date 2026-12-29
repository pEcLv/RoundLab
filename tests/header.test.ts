import { expect, it } from 'vitest'
import { checkHeader } from '../src/parser/header'

const bytes = (s: string) => new TextEncoder().encode(s)

it('只接受 CS2 录像头，并认出常见压缩包', () => {
  expect(checkHeader(bytes('PBDEMS2\0xxxx')).ok).toBe(true)
  expect(checkHeader(bytes('BZh9'))).toMatchObject({ ok: false, message: expect.stringContaining('bz2') })
  expect(checkHeader(new Uint8Array([0x28, 0xb5, 0x2f, 0xfd]))).toMatchObject({ message: expect.stringContaining('zst') })
  expect(checkHeader(bytes('HL2DEMO\0'))).toMatchObject({ message: expect.stringContaining('旧版') })
  expect(checkHeader(new Uint8Array()).ok).toBe(false)
})
