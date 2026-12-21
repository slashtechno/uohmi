import * as db from './db'

// Cleanup that runs in the background of normal use, since there's no scheduler. Each task finds its
// own work from the data (a tab's deletedAt, an upload's age), so running one late or twice is harmless.
const DAY = 24 * 60 * 60 * 1000

const TASKS: Record<string, { everyMs: number; run: () => Promise<void> }> = {
  purgeDeletedTabs: { everyMs: DAY, run: db.purgeExpiredTabs },
  sweepAbandonedUploads: { everyMs: DAY, run: db.sweepAbandonedUploads },
  clearStaleThrottles: { everyMs: DAY, run: () => db.clearStaleThrottles(DAY) },
}

// Each server instance checks the Housekeeping table at most this often, to spare gsdb's read budget.
const CHECK_EVERY_MS = 60 * 60 * 1000
let lastCheck = 0

/** Runs the tasks that are due. The proxy calls it on every request, after responding (`waitUntil`). */
export async function runDueTasks() {
  if (Date.now() - lastCheck < CHECK_EVERY_MS) return
  lastCheck = Date.now()
  const lastRuns = await db.lastTaskRuns()
  for (const [name, task] of Object.entries(TASKS)) {
    const last = lastRuns.get(name)
    if (last && Date.now() - Date.parse(last) < task.everyMs) continue
    // Recorded before running, so another instance checking meanwhile doesn't start it too.
    await db.recordTaskRun(name, new Date().toISOString(), !last)
    await task.run().catch(e => console.error(`housekeeping: ${name} failed`, e))
  }
}
