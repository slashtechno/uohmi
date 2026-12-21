import { expect, test } from 'bun:test'
import { safeNextPath } from './auth'

test('?next= only ever leads to a same-site path', () => {
  expect(safeNextPath('/tabs/abc?show=memos#x')).toBe('/tabs/abc?show=memos#x')
  for (const evil of ['//evil.com', '/\\evil.com', '/\t/evil.com', '/\n/evil.com', '/.//evil.com', '/a/..//evil.com', 'https://evil.com', 'evil.com', '', undefined]) {
    expect(safeNextPath(evil)).toBe('/')
  }
})
