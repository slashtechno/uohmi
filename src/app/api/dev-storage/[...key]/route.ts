import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { adminRoute } from '@/lib/action'
import { usesLocalDriver } from '@/lib/env'
import { localFilePath } from '@/lib/db/local'
import { serveFile } from '@/lib/serve-file'

// Stands in for presigned storage URLs when the local dev driver is active. 404s otherwise.
type Ctx = { params: Promise<{ key: string[] }> }
const keyOf = async ({ params }: Ctx) => (await params).key.join('/')

export const PUT = adminRoute<Ctx>(async (req, ctx) => {
  if (!usesLocalDriver()) return new NextResponse(null, { status: 404 })
  const file = localFilePath(await keyOf(ctx))
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, Buffer.from(await req.arrayBuffer()))
  return new NextResponse(null, { status: 200 })
})

export const GET = adminRoute<Ctx>(async (_req, ctx) => {
  if (!usesLocalDriver()) return new NextResponse(null, { status: 404 })
  return serveFile(await keyOf(ctx), 'no-store')
})
