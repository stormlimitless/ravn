import Link from 'next/link'
import { ArrowLeft, ArrowRight, Image as ImageIcon, MousePointerClick, Palette, Plus, Trash2, Type, X } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { EmptyState } from '@/components/empty-state'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { requireOrg } from '@/lib/auth/current-user'
import { getBrandKit, listLogoAssets, type BrandFontCategory } from '@/lib/brand/brand-kit'
import { readableTextColor } from '@/lib/brand/contrast'
import { listAssets } from '@/lib/content/assets'
import { formErrorMessage } from '@/lib/form-errors'
import { addColorAction, addFontAction, deleteButtonStyleAction, moveLogoAction, removeColorAction, removeFontAction, removeLogoAction } from './actions'
import { ButtonStyleDialog } from './button-style-dialog'
import { ColorField } from './color-field'
import { LogoPicker } from './logo-picker'

const CATEGORY_LABELS: Record<BrandFontCategory, string> = { heading: 'Headings', body: 'Body' }

export default async function BrandKitPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { org } = await requireOrg()
  const q = await searchParams
  const kit = await getBrandKit(org.id)
  const [logos, images] = await Promise.all([listLogoAssets(org.id, kit.logoAssetIds), listAssets(org.id, { kind: 'image', sort: 'name_asc', perPage: 100 })])
  const candidates = images.items.filter((asset) => !kit.logoAssetIds.includes(asset.id)).map((asset) => ({ id: asset.id, name: asset.name }))
  return (
    <>
      <PageHeader title="Brand kit" description="One set of logos, fonts, colors and button styles for every campaign and signup form." />
      {q.error && <Alert variant="destructive" className="mb-4"><AlertTitle>Error</AlertTitle><AlertDescription>{formErrorMessage(q.error)}</AlertDescription></Alert>}

      <div className="space-y-6">
        <Card>
          <CardHeader className="has-data-[slot=card-action]:grid-cols-1 sm:has-data-[slot=card-action]:grid-cols-[1fr_auto]">
            <CardTitle>Logos</CardTitle>
            <CardDescription>The first logo is your primary one. Uploads live in the content studio; this page only chooses and orders them.</CardDescription>
            <CardAction className="flex flex-wrap gap-2 col-start-1 row-span-1 row-start-auto justify-self-start sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:justify-self-end">
              <LogoPicker candidates={candidates} />
              <Link href="/content" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>Upload in content studio</Link>
            </CardAction>
          </CardHeader>
          <CardContent>
            {logos.length === 0 ? (
              <EmptyState icon={ImageIcon} title="No logos yet." action={<LogoPicker candidates={candidates} label="Choose your first logo" />} />
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
                {logos.map((logo, i) => (
                  <div key={logo.id} className="overflow-hidden rounded-lg ring-1 ring-foreground/10">
                    <div className="flex h-28 items-center justify-center bg-muted p-3">
                      {/* eslint-disable-next-line @next/next/no-img-element -- asset bytes stream from an org-scoped API route at an unknown intrinsic size, so next/image has nothing to optimize against */}
                      <img src={`/api/assets/${logo.id}`} alt={logo.name} className="max-h-full max-w-full object-contain" />
                    </div>
                    <div className="space-y-1 p-2">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-medium">{logo.name}</span>
                        {i === 0 && <Badge variant="secondary" className="shrink-0">Primary</Badge>}
                      </div>
                      <div className="flex gap-1">
                        <form action={moveLogoAction}>
                          <input type="hidden" name="id" value={logo.id} />
                          <input type="hidden" name="delta" value="earlier" />
                          <Button type="submit" size="icon-xs" variant="ghost" disabled={i === 0} aria-label={`Move ${logo.name} earlier`}><ArrowLeft /></Button>
                        </form>
                        <form action={moveLogoAction}>
                          <input type="hidden" name="id" value={logo.id} />
                          <input type="hidden" name="delta" value="later" />
                          <Button type="submit" size="icon-xs" variant="ghost" disabled={i === logos.length - 1} aria-label={`Move ${logo.name} later`}><ArrowRight /></Button>
                        </form>
                        <form action={removeLogoAction} className="ml-auto">
                          <input type="hidden" name="id" value={logo.id} />
                          <Button type="submit" size="icon-xs" variant="ghost" className="text-destructive" aria-label={`Remove ${logo.name}`}><Trash2 /></Button>
                        </form>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Fonts</CardTitle>
            <CardDescription>Name the faces you design with. Each one is tagged for headings or for body copy.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form action={addFontAction} className="flex flex-wrap items-end gap-2">
              <div className="space-y-1"><Label htmlFor="font-name">Font</Label><Input id="font-name" name="name" placeholder="Helvetica Neue" required className="w-56" /></div>
              <div className="space-y-1">
                <Label htmlFor="font-category">Used for</Label>
                <Select name="category" defaultValue="heading">
                  <SelectTrigger id="font-category" className="w-36"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="heading">Headings</SelectItem>
                    <SelectItem value="body">Body</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button type="submit"><Plus /> Add font</Button>
            </form>
            {kit.fonts.length === 0 ? (
              <EmptyState icon={Type} title="No fonts yet." />
            ) : (
              <ul className="divide-y rounded-lg border">
                {kit.fonts.map((font, i) => (
                  <li key={`${font.category}-${font.name}-${i}`} className="flex items-center gap-2 px-3 py-2">
                    {/* Rendered in the face itself when the viewer happens to have it installed. */}
                    <span className="flex-1 truncate text-sm font-medium" style={{ fontFamily: font.name }}>{font.name}</span>
                    <Badge variant="outline" className="shrink-0">{CATEGORY_LABELS[font.category]}</Badge>
                    <form action={removeFontAction}>
                      <input type="hidden" name="index" value={i} />
                      <Button type="submit" size="icon-sm" variant="ghost" className="text-destructive" aria-label={`Remove ${font.name}`}><Trash2 /></Button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Colors</CardTitle>
            <CardDescription>Hex values, stored lowercase and de-duplicated.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form action={addColorAction} className="flex items-end gap-2">
              <ColorField name="color" label="Hex" />
              <Button type="submit"><Plus /> Add color</Button>
            </form>
            {kit.colors.length === 0 ? (
              <EmptyState icon={Palette} title="No colors yet." />
            ) : (
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-8">
                {kit.colors.map((color) => {
                  // Derived from the swatch's own luminance so the label reads on #181548 and on #fefefe.
                  const label = readableTextColor(color)
                  return (
                    <div key={color} className="relative flex h-20 items-end rounded-lg p-2 ring-1 ring-inset ring-foreground/10" style={{ backgroundColor: color }}>
                      <span className="font-mono text-xs" style={{ color: label }}>{color}</span>
                      <form action={removeColorAction} className="absolute top-1 right-1">
                        <input type="hidden" name="color" value={color} />
                        <Button type="submit" size="icon-xs" variant="ghost" className="hover:bg-foreground/10" style={{ color: label }} aria-label={`Remove ${color}`}><X /></Button>
                      </form>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="has-data-[slot=card-action]:grid-cols-1 sm:has-data-[slot=card-action]:grid-cols-[1fr_auto]">
            <CardTitle>Button styles</CardTitle>
            <CardDescription>Every preview below is drawn with that style&apos;s own saved values.</CardDescription>
            <CardAction className="col-start-1 row-span-1 row-start-auto justify-self-start sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:justify-self-end"><ButtonStyleDialog /></CardAction>
          </CardHeader>
          <CardContent>
            {kit.buttonStyles.length === 0 ? (
              <EmptyState icon={MousePointerClick} title="No button styles yet." action={<ButtonStyleDialog />} />
            ) : (
              <ul className="divide-y rounded-lg border">
                {kit.buttonStyles.map((style, i) => (
                  <li key={`${style.name}-${i}`} className="flex flex-wrap items-center gap-3 px-3 py-3">
                    <span
                      className="inline-flex items-center px-4 py-2 text-sm font-medium"
                      style={{ backgroundColor: style.backgroundColor, color: style.textColor, borderStyle: 'solid', borderColor: style.borderColor, borderWidth: style.borderWidth, borderRadius: style.borderRadius }}
                    >
                      {style.name}
                    </span>
                    <code className="text-xs text-muted-foreground">{style.backgroundColor} / {style.textColor} · {style.borderRadius}px radius · {style.borderWidth}px {style.borderColor}</code>
                    <div className="ml-auto flex gap-1">
                      <ButtonStyleDialog index={i} style={style} />
                      <form action={deleteButtonStyleAction}>
                        <input type="hidden" name="index" value={i} />
                        <Button type="submit" size="icon-sm" variant="ghost" className="text-destructive" aria-label={`Delete ${style.name}`}><Trash2 /></Button>
                      </form>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  )
}
