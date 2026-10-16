'use client'

import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, ChevronDown, Italic, Minus, Plus, Underline } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ALIGNS, DIVIDER_STYLES, TEXT_ROLES, type Align, type DesignStyles, type DividerStyle, type MobileTextStyle, type TextRole, type TextStyle } from '@/lib/campaigns/design'

const ROLE_LABELS: Record<TextRole, string> = { p: 'P', h1: 'H1', h2: 'H2', h3: 'H3', h4: 'H4' }
const ALIGN_ICONS = { left: AlignLeft, center: AlignCenter, right: AlignRight } as const
const FONT_CHOICES = ['Helvetica', 'Arial', 'Georgia', 'Times New Roman', 'Courier New', 'Tahoma', 'Trebuchet MS', 'Verdana']

function Section({ title, children, open }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group/section rounded-lg border">
      <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-sm font-medium">
        {title}
        <ChevronDown className="size-4 text-muted-foreground transition-transform group-open/section:rotate-180" />
      </summary>
      <div className="space-y-3 border-t px-3 py-3">{children}</div>
    </details>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <div className="flex items-center gap-1.5">{children}</div>
    </div>
  )
}

function ColorField({ label, value, onChange, swatches }: { label: string; value: string; onChange: (v: string) => void; swatches: string[] }) {
  return (
    <div className="space-y-1.5">
      <Row label={label}>
        <input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="size-7 cursor-pointer rounded border bg-transparent p-0.5" />
        <Input value={value} onChange={(e) => onChange(e.target.value)} className="h-7 w-24 font-mono text-xs" aria-label={`${label} hex`} />
      </Row>
      {swatches.length > 0 && (
        <div className="flex flex-wrap gap-1 pl-1">
          {swatches.map((hex) => (
            <button key={hex} type="button" title={hex} aria-label={`Use ${hex}`} onClick={() => onChange(hex)} className="size-4 rounded-sm border" style={{ background: hex }} />
          ))}
        </div>
      )}
    </div>
  )
}

function Stepper({ label, value, min, max, step = 1, suffix, onChange }: { label: string; value: number; min: number; max: number; step?: number; suffix?: string; onChange: (v: number) => void }) {
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n * 100) / 100))
  const btn = 'flex size-7 items-center justify-center rounded-md border text-foreground/70 hover:bg-muted [&_svg]:size-3.5'
  return (
    <Row label={label}>
      <button type="button" className={btn} aria-label={`Decrease ${label}`} onClick={() => onChange(clamp(value - step))}><Minus /></button>
      <Input type="number" value={value} min={min} max={max} step={step} onChange={(e) => onChange(clamp(Number(e.target.value)))} className="h-7 w-16 text-center text-xs" aria-label={label} />
      {suffix && <span className="w-5 text-xs text-muted-foreground">{suffix}</span>}
      <button type="button" className={btn} aria-label={`Increase ${label}`} onClick={() => onChange(clamp(value + step))}><Plus /></button>
    </Row>
  )
}

function Toggle({ active, label, onClick, children }: { active: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} aria-pressed={active} onClick={onClick} className={`flex size-7 items-center justify-center rounded-md border [&_svg]:size-3.5 ${active ? 'border-primary bg-primary/10 text-primary' : 'text-foreground/70 hover:bg-muted'}`}>
      {children}
    </button>
  )
}

function AlignPicker({ value, onChange }: { value: Align; onChange: (a: Align) => void }) {
  return (
    <Row label="Alignment">
      {ALIGNS.map((a) => {
        const Icon = ALIGN_ICONS[a]
        return <Toggle key={a} active={value === a} label={`Align ${a}`} onClick={() => onChange(a)}><Icon /></Toggle>
      })}
      <Toggle active={false} label="Justify (not supported in email)" onClick={() => onChange('left')}><AlignJustify /></Toggle>
    </Row>
  )
}

function TextControls({ style, fonts, swatches, onChange }: { style: TextStyle; fonts: string[]; swatches: string[]; onChange: (patch: Partial<TextStyle>) => void }) {
  return (
    <div className="space-y-3">
      <Row label="Font family">
        <Select value={style.font ?? ''} onValueChange={(v) => onChange({ font: v || null })} items={Object.fromEntries([['', 'Default'], ...fonts.map((f) => [f, f])])}>
          <SelectTrigger size="sm" className="w-40"><SelectValue placeholder="Default" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="">Default</SelectItem>
            {fonts.map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}
          </SelectContent>
        </Select>
      </Row>
      <Stepper label="Size" value={style.size} min={8} max={80} suffix="px" onChange={(size) => onChange({ size })} />
      <ColorField label="Colour" value={style.color} onChange={(color) => onChange({ color })} swatches={swatches} />
      <Row label="Style">
        <Toggle active={style.bold} label="Bold" onClick={() => onChange({ bold: !style.bold })}><Bold /></Toggle>
        <Toggle active={style.italic} label="Italic" onClick={() => onChange({ italic: !style.italic })}><Italic /></Toggle>
        <Toggle active={style.underline} label="Underline" onClick={() => onChange({ underline: !style.underline })}><Underline /></Toggle>
      </Row>
      <AlignPicker value={style.align} onChange={(align) => onChange({ align })} />
      <Stepper label="Line height" value={style.lineHeight} min={0.8} max={3} step={0.1} onChange={(lineHeight) => onChange({ lineHeight })} />
      <Stepper label="Letter spacing" value={style.letterSpacing} min={-5} max={20} step={0.5} suffix="px" onChange={(letterSpacing) => onChange({ letterSpacing })} />
      <Row label="Text direction">
        <Select value={style.direction} onValueChange={(v) => onChange({ direction: v === 'rtl' ? 'rtl' : 'ltr' })} items={{ ltr: 'Left to right', rtl: 'Right to left' }}>
          <SelectTrigger size="sm" className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ltr">Left to right</SelectItem>
            <SelectItem value="rtl">Right to left</SelectItem>
          </SelectContent>
        </Select>
      </Row>
    </div>
  )
}

type Props = { styles: DesignStyles; brandColors: string[]; brandFonts: string[]; onChange: (styles: DesignStyles) => void }

export function StylesPanel({ styles, brandColors, brandFonts, onChange }: Props) {
  const swatches = [...new Set(brandColors)].slice(0, 12)
  const fonts = [...new Set([...brandFonts, ...FONT_CHOICES])]
  const patchText = (role: TextRole, patch: Partial<TextStyle>) => onChange({ ...styles, text: { ...styles.text, [role]: { ...styles.text[role], ...patch } } })
  const setMobile = (role: TextRole, patch: Partial<MobileTextStyle>) =>
    onChange({ ...styles, mobile: { ...styles.mobile, [role]: { ...styles.mobile[role], ...patch } } })

  return (
    <Tabs defaultValue="desktop">
      <TabsList className="w-full">
        <TabsTrigger value="desktop">Desktop</TabsTrigger>
        <TabsTrigger value="mobile">Mobile</TabsTrigger>
      </TabsList>

      <TabsContent value="desktop" className="space-y-2 pt-3">
        <Section title="Email" open>
          <ColorField label="Background colour" value={styles.email.background} onChange={(background) => onChange({ ...styles, email: { ...styles.email, background } })} swatches={swatches} />
          <ColorField label="Content background" value={styles.email.contentBackground} onChange={(contentBackground) => onChange({ ...styles, email: { ...styles.email, contentBackground } })} swatches={swatches} />
          <Stepper label="Content width" value={styles.email.contentWidth} min={400} max={600} step={8} suffix="px" onChange={(contentWidth) => onChange({ ...styles, email: { ...styles.email, contentWidth } })} />
          <p className="text-xs text-muted-foreground">The email itself is a 600px table — this is the width of the content inside it.</p>
        </Section>

        <Section title="Text">
          <Tabs defaultValue="p">
            <TabsList className="w-full">
              {TEXT_ROLES.map((role) => <TabsTrigger key={role} value={role}>{ROLE_LABELS[role]}</TabsTrigger>)}
            </TabsList>
            {TEXT_ROLES.map((role) => (
              <TabsContent key={role} value={role} className="pt-3">
                <TextControls style={styles.text[role]} fonts={fonts} swatches={swatches} onChange={(patch) => patchText(role, patch)} />
              </TabsContent>
            ))}
          </Tabs>
        </Section>

        <Section title="Link">
          <ColorField label="Colour" value={styles.link.color} onChange={(color) => onChange({ ...styles, link: { ...styles.link, color } })} swatches={swatches} />
          <Row label="Underline">
            <Toggle active={styles.link.underline} label="Underline links" onClick={() => onChange({ ...styles, link: { ...styles.link, underline: !styles.link.underline } })}><Underline /></Toggle>
          </Row>
        </Section>

        <Section title="Button">
          <ColorField label="Background" value={styles.button.background} onChange={(background) => onChange({ ...styles, button: { ...styles.button, background } })} swatches={swatches} />
          <ColorField label="Text colour" value={styles.button.color} onChange={(color) => onChange({ ...styles, button: { ...styles.button, color } })} swatches={swatches} />
          <Stepper label="Corner radius" value={styles.button.radius} min={0} max={32} suffix="px" onChange={(radius) => onChange({ ...styles, button: { ...styles.button, radius } })} />
          <Stepper label="Text size" value={styles.button.fontSize} min={10} max={28} suffix="px" onChange={(fontSize) => onChange({ ...styles, button: { ...styles.button, fontSize } })} />
          <Stepper label="Padding (vertical)" value={styles.button.paddingY} min={4} max={40} suffix="px" onChange={(paddingY) => onChange({ ...styles, button: { ...styles.button, paddingY } })} />
          <Stepper label="Padding (sides)" value={styles.button.paddingX} min={6} max={80} suffix="px" onChange={(paddingX) => onChange({ ...styles, button: { ...styles.button, paddingX } })} />
          <AlignPicker value={styles.button.align} onChange={(align) => onChange({ ...styles, button: { ...styles.button, align } })} />
          <Row label="Full width">
            <input type="checkbox" checked={styles.button.fullWidth} onChange={(e) => onChange({ ...styles, button: { ...styles.button, fullWidth: e.target.checked } })} className="size-4" aria-label="Full-width buttons" />
          </Row>
        </Section>

        <Section title="Divider">
          <ColorField label="Colour" value={styles.divider.color} onChange={(color) => onChange({ ...styles, divider: { ...styles.divider, color } })} swatches={swatches} />
          <Stepper label="Spacing" value={styles.divider.spacing} min={0} max={96} step={4} suffix="px" onChange={(spacing) => onChange({ ...styles, divider: { ...styles.divider, spacing } })} />
          <Stepper label="Thickness" value={styles.divider.thickness} min={1} max={8} suffix="px" onChange={(thickness) => onChange({ ...styles, divider: { ...styles.divider, thickness } })} />
          <Row label="Style">
            <Select value={styles.divider.style} onValueChange={(v) => onChange({ ...styles, divider: { ...styles.divider, style: (v ?? 'solid') as DividerStyle } })}>
              <SelectTrigger size="sm" aria-label="Divider style" className="w-32"><SelectValue /></SelectTrigger>
              <SelectContent>{DIVIDER_STYLES.map((d) => <SelectItem key={d} value={d}>{d[0].toUpperCase() + d.slice(1)}</SelectItem>)}</SelectContent>
            </Select>
          </Row>
          <p className="text-xs text-muted-foreground">A solid rule is drawn as a filled table cell so Outlook renders it; dashes and dots come from a border.</p>
        </Section>
      </TabsContent>

      <TabsContent value="mobile" className="space-y-3 pt-3">
        <p className="text-sm text-muted-foreground">
          Type sizes a phone should use instead. Leave a field empty to keep the desktop value.
        </p>
        {TEXT_ROLES.map((role) => (
          <Row key={role} label={ROLE_LABELS[role]}>
            <Input
              type="number"
              min={8}
              max={96}
              placeholder={String(styles.text[role].size)}
              aria-label={`${ROLE_LABELS[role]} mobile size`}
              value={styles.mobile[role].size ?? ''}
              onChange={(e) => setMobile(role, { size: e.target.value === '' ? null : Number(e.target.value) })}
              className="h-7 w-20"
            />
            <Input
              type="number"
              min={1}
              max={3}
              step={0.1}
              placeholder={String(styles.text[role].lineHeight)}
              aria-label={`${ROLE_LABELS[role]} mobile line height`}
              value={styles.mobile[role].lineHeight ?? ''}
              onChange={(e) => setMobile(role, { lineHeight: e.target.value === '' ? null : Number(e.target.value) })}
              className="h-7 w-20"
            />
          </Row>
        ))}
        <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
          <li>Below 620px the container becomes full width and columns stack in document order.</li>
          <li>Overrides ship as one media query; a client that strips it keeps the desktop sizes.</li>
        </ul>
      </TabsContent>
    </Tabs>
  )
}
