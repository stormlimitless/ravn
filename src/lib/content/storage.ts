import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

// Same data root the CSV importer uses (see lib/contacts/csv-import.ts); /data is gitignored.
export function assetsDir(): string {
  return path.join(process.env.RAVN_DATA_DIR ?? './data', 'assets')
}

// Ids are cuids, so there is nothing user-controlled in the path — the filename
// deliberately drops the original extension; the mime type lives in the database.
export function assetFilePath(assetId: string): string {
  return path.join(assetsDir(), assetId)
}

export async function writeAssetFile(assetId: string, bytes: Buffer): Promise<void> {
  await mkdir(assetsDir(), { recursive: true })
  await writeFile(assetFilePath(assetId), bytes)
}

export async function readAssetFile(assetId: string): Promise<Buffer | null> {
  return readFile(assetFilePath(assetId)).catch(() => null)
}

export async function deleteAssetFile(assetId: string): Promise<void> {
  await rm(assetFilePath(assetId), { force: true })
}
