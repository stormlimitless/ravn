'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireOrg } from '@/lib/auth/current-user'
import { AssetError, createAssetFolder, deleteAssetFolder, deleteAssets, moveAssetsToFolder, renameAsset } from '@/lib/content/assets'

export type FormState = { error?: string; ok?: boolean }

const FileName = z.string().trim().min(1, 'Enter a file name').max(255, 'Use at most 255 characters')
const FolderName = z.string().trim().min(1, 'Enter a folder name').max(100, 'Use at most 100 characters')

const ids = (formData: FormData) => formData.getAll('ids').map(String).filter(Boolean)

export async function renameAssetAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireOrg()
  const name = FileName.safeParse(String(formData.get('name') ?? ''))
  if (!name.success) return { error: name.error.issues[0].message }
  try {
    await renameAsset(org.id, String(formData.get('id') ?? ''), name.data)
  } catch (err) {
    if (!(err instanceof AssetError)) throw err
    return { error: err.message }
  }
  revalidatePath('/content')
  return { ok: true }
}

export async function deleteAssetsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireOrg()
  const selected = ids(formData)
  if (selected.length === 0) return { error: 'Select at least one file.' }
  const removed = await deleteAssets(org.id, selected)
  revalidatePath('/content')
  if (removed === 0) return { error: 'Those files could not be found.' }
  return { ok: true }
}

export async function moveAssetsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireOrg()
  const selected = ids(formData)
  if (selected.length === 0) return { error: 'Select at least one file.' }
  // The select submits '' for "unfiled"; moveAssetsToFolder takes null for that.
  const folderId = String(formData.get('folderId') ?? '') || null
  let moved: number
  try {
    moved = await moveAssetsToFolder(org.id, selected, folderId)
  } catch (err) {
    if (!(err instanceof AssetError)) throw err
    return { error: err.message }
  }
  revalidatePath('/content')
  if (moved === 0) return { error: 'Those files could not be found.' }
  return { ok: true }
}

export async function createAssetFolderAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireOrg()
  const name = FolderName.safeParse(String(formData.get('name') ?? ''))
  if (!name.success) return { error: name.error.issues[0].message }
  try {
    await createAssetFolder(org.id, name.data)
  } catch (err) {
    if (!(err instanceof AssetError)) throw err
    return { error: err.message }
  }
  revalidatePath('/content')
  return { ok: true }
}

export async function deleteAssetFolderAction(formData: FormData) {
  const { org } = await requireOrg()
  let error: string | undefined
  try {
    await deleteAssetFolder(org.id, String(formData.get('id') ?? ''))
  } catch (err) {
    if (!(err instanceof AssetError)) throw err
    error = err.message
  }
  revalidatePath('/content')
  // The deleted folder was very likely the active filter, so drop back to every folder rather
  // than leaving ?folder= pointing at something that no longer exists.
  redirect(error ? `/content?error=${encodeURIComponent(error)}` : '/content')
}
