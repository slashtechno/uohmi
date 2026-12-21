import { expect, test } from 'bun:test'
import { Glob } from 'bun'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { PUBLIC_PATHS } from '@/proxy'

// Admin routes and actions must check the session themselves (the proxy alone isn't enough: server
// actions can be posted to any path). These checks fail when a new file forgets to.
const APP = path.join(import.meta.dir, '..', 'app')
const files = (pattern: string) => [...new Glob(pattern).scanSync(APP)]

test('every non-public route handler is wrapped in adminRoute', () => {
  const routes = files('api/**/route.ts')
  expect(routes.length).toBeGreaterThan(0)
  for (const file of routes) {
    const source = readFileSync(path.join(APP, file), 'utf8')
    const url = `/${path.dirname(file).replace(/\[\.\.\.(\w+)\]/g, 'x/y').replace(/\[(\w+)\]/g, 'x')}/`
    const isPublic = PUBLIC_PATHS.some(p => p.test(url))
    const exported = [...source.matchAll(/export (?:async function|const) (GET|POST|PUT|PATCH|DELETE)\b(.*)/g)]
    expect(exported.length).toBeGreaterThan(0)
    for (const [, method, rest] of exported) {
      if (!isPublic) expect(`${file} ${method}: ${/^\s*=\s*adminRoute\b/.test(rest) ? 'adminRoute' : 'unguarded'}`).toBe(`${file} ${method}: adminRoute`)
    }
  }
})

test('every admin server action is wrapped in adminAction', () => {
  // Found by directive, not file name, so a new 'use server' module can't slip past.
  const actionFiles = files('**/*.{ts,tsx}')
    .filter(f => !f.startsWith('(public)/'))
    .filter(f => /^\s*['"]use server['"]/.test(readFileSync(path.join(APP, f), 'utf8')))
  expect(actionFiles).toContain('(admin)/tabs/actions.ts')
  for (const file of actionFiles) {
    const source = readFileSync(path.join(APP, file), 'utf8')
    for (const [, name, rest] of source.matchAll(/^export const (\w+) = (.*)$/gm)) {
      expect(`${file} ${name}: ${rest.startsWith('adminAction(') ? 'adminAction' : 'unguarded'}`).toBe(`${file} ${name}: adminAction`)
    }
    // Plain exported functions are allowed only when they need no session (signing out).
    const plain = [...source.matchAll(/^export async function (\w+)/gm)].map(m => m[1])
    expect(plain.filter(n => n !== 'signOut')).toEqual([])
  }
})
