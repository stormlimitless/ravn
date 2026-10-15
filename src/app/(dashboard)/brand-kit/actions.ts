'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireOrg } from '@/lib/auth/current-user'
import { addColor, BrandKitError, getBrandKit, listLogoAssets, removeColor, setButtonStyles, setFonts, setLogoAssetIds } from '@/lib/brand/brand-kit'

export type FormState = { error?: string; ok?: boolean }

const PATH = '/brand-kit'

// Plain (non-dialog) forms have nowhere to render a returned error, so they surface it the way
// the campaign list does: revalidate, then bounce back with ?error=.
function fail(error: string): never {
  revalidatePath(PATH)
  redirect(`${PATH}?error=${encodeURIComponent(error)}`)
}

function reordered(ids: string[], id: string, delta: number): string[] {
  const from = ids.indexOf(id)
  const to = from + delta
  if (from < 0 || to < 0 || to >= ids.length) return ids
  const next = [...ids]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}

export async function addLogoAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireOrg()
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Choose a file to use as a logo.' }
  const kit = await getBrandKit(org.id)
  if (kit.logoAssetIds.includes(id)) return { ok: true }
  let updated
  try {
    updated = await setLogoAssetIds(org.id, [...kit.logoAssetIds, id])
  } catch (err) {
    if (!(err instanceof BrandKitError)) throw err
    return { error: err.message }
  }
  // setLogoAssetIds drops ids this organization does not own, so a forged id lands here silently.
  if (!updated.logoAssetIds.includes(id)) return { error: 'That file could not be found.' }
  revalidatePath(PATH)
  return { ok: true }
}

export async function moveLogoAction(formData: FormData) {
  const { org } = await requireOrg()
  const id = String(formData.get('id') ?? '')
  const kit = await getBrandKit(org.id)
  // Reorder the list the user can actually see: a logo whose asset was deleted still sits in
  // logoAssetIds but renders nowhere, and would otherwise swallow a step.
  const visible = (await listLogoAssets(org.id, kit.logoAssetIds)).map((asset) => asset.id)
  try {
    await setLogoAssetIds(org.id, reordered(visible, id, formData.get('delta') === 'earlier' ? -1 : 1))
  } catch (err) {
    if (!(err instanceof BrandKitError)) throw err
    fail(err.message)
  }
  revalidatePath(PATH)
}

export async function removeLogoAction(formData: FormData) {
  const { org } = await requireOrg()
  const id = String(formData.get('id') ?? '')
  const kit = await getBrandKit(org.id)
  try {
    await setLogoAssetIds(org.id, kit.logoAssetIds.filter((logoId) => logoId !== id))
  } catch (err) {
    if (!(err instanceof BrandKitError)) throw err
    fail(err.message)
  }
  revalidatePath(PATH)
}

const FontFields = z.object({ name: z.string().trim().min(1, 'Enter a font name.').max(100, 'Use at most 100 characters.'), category: z.enum(['heading', 'body']) })

export async function addFontAction(formData: FormData) {
  const { org } = await requireOrg()
  const parsed = FontFields.safeParse(Object.fromEntries(formData))
  if (!parsed.success) fail(parsed.error.issues[0].message)
  const kit = await getBrandKit(org.id)
  try {
    await setFonts(org.id, [...kit.fonts, parsed.data])
  } catch (err) {
    if (!(err instanceof BrandKitError)) throw err
    fail(err.message)
  }
  revalidatePath(PATH)
}

export async function removeFontAction(formData: FormData) {
  const { org } = await requireOrg()
  const index = Number(formData.get('index'))
  const kit = await getBrandKit(org.id)
  if (!Number.isInteger(index) || index < 0 || index >= kit.fonts.length) fail('That font could not be found.')
  await setFonts(org.id, kit.fonts.filter((_, i) => i !== index))
  revalidatePath(PATH)
}

export async function addColorAction(formData: FormData) {
  const { org } = await requireOrg()
  try {
    await addColor(org.id, String(formData.get('color') ?? ''))
  } catch (err) {
    if (!(err instanceof BrandKitError)) throw err
    fail(err.message)
  }
  revalidatePath(PATH)
}

export async function removeColorAction(formData: FormData) {
  const { org } = await requireOrg()
  try {
    await removeColor(org.id, String(formData.get('color') ?? ''))
  } catch (err) {
    if (!(err instanceof BrandKitError)) throw err
    fail(err.message)
  }
  revalidatePath(PATH)
}

const ButtonStyleFields = z.object({
  // -1, or an index past the end, appends; anything else replaces that style in place.
  index: z.coerce.number().int().default(-1),
  name: z.string(),
  backgroundColor: z.string(),
  textColor: z.string(),
  borderRadius: z.coerce.number().int(),
  borderWidth: z.coerce.number().int(),
  borderColor: z.string(),
})

export async function saveButtonStyleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireOrg()
  const parsed = ButtonStyleFields.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const { index, ...style } = parsed.data
  const kit = await getBrandKit(org.id)
  const next = index >= 0 && index < kit.buttonStyles.length ? kit.buttonStyles.map((s, i) => (i === index ? style : s)) : [...kit.buttonStyles, style]
  try {
    await setButtonStyles(org.id, next)
  } catch (err) {
    if (!(err instanceof BrandKitError)) throw err
    return { error: err.message }
  }
  revalidatePath(PATH)
  return { ok: true }
}

export async function deleteButtonStyleAction(formData: FormData) {
  const { org } = await requireOrg()
  const index = Number(formData.get('index'))
  const kit = await getBrandKit(org.id)
  if (!Number.isInteger(index) || index < 0 || index >= kit.buttonStyles.length) fail('That button style could not be found.')
  await setButtonStyles(org.id, kit.buttonStyles.filter((_, i) => i !== index))
  revalidatePath(PATH)
}
