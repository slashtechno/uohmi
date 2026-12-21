'use server'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { adminAction } from '@/lib/action'
import { endSession } from '@/lib/auth'
import { deleteStoredFile, findUnreferencedFiles } from '@/lib/db'
import { plural } from '@/lib/format'

/** Deletes stored receipts no tab points at, re-checking each one at delete time. */
export const deleteOrphanedFiles = adminAction(async (keys: string[]) => {
  const requested = z.array(z.string()).min(1).parse(keys)
  const { orphaned } = await findUnreferencedFiles()
  const deletable = requested.filter(k => orphaned.includes(k))
  await Promise.all(deletable.map(deleteStoredFile))
  return { message: `Deleted ${plural(deletable.length, 'file')}` }
})

export async function signOut() {
  await endSession()
  redirect('/login')
}
