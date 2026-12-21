import { env, usesLocalDriver } from '../env'
import type { Table } from './schema'

export type Row = Record<string, unknown>
export interface StoredFile { key: string; lastModified: number }

/** The storage backend: GSDB (Google Sheets + S3) in production, files under .data/ in local dev. */
export interface Driver {
  all(table: Table): Promise<Row[]>
  where(table: Table, field: string, value: string): Promise<Row[]>
  insert(table: Table, rows: Row[]): Promise<void>
  /** Patches every row where `field` equals `value`. */
  update(table: Table, field: string, value: string, patch: Row): Promise<void>
  /** Deletes every row where `field` equals `value`. */
  remove(table: Table, field: string, value: string): Promise<void>

  /** A URL the browser can PUT the file's bytes to. */
  presignUpload(key: string): Promise<string>
  /** A short-lived URL to the file's bytes, or null if storage can't produce one. */
  downloadUrl(key: string): Promise<string | null>
  read(key: string): Promise<ArrayBuffer | null>
  deleteFile(key: string): Promise<void>
  listFiles(): Promise<StoredFile[]>
}

let driver: Promise<Driver> | undefined

export function getDriver(): Promise<Driver> {
  driver ??= usesLocalDriver()
    ? import('./local').then(m => m.localDriver())
    : import('./gsdb').then(m => {
        const e = env()
        return m.gsdbDriver({ url: e.GSDB_URL!, appId: e.GSDB_APP_ID!, apiKey: e.GSDB_API_KEY! })
      })
  return driver
}
