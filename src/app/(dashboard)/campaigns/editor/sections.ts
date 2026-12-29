import { AppWindow, Columns3, LayoutTemplate, type LucideIcon, Megaphone, Newspaper, PanelBottom, Quote, ShoppingBag } from 'lucide-react'
import { newBlockId, type BlockLayout, type ColumnLeaf, type DesignBlock } from '@/lib/campaigns/design'

/**
 * Ready-made stretches of an email, built only from blocks the renderer already has, so a section
 * is a shortcut and never a new kind of output. Each call returns fresh ids.
 */
export type Section = { id: string; label: string; description: string; icon: LucideIcon; make: () => DesignBlock[] }

const BAND: BlockLayout = { background: '#f4f4f5', paddingTop: 0, paddingBottom: 0, hiddenOn: null }
const band = (layout: Partial<BlockLayout> = {}): BlockLayout => ({ ...BAND, ...layout })

const heading = (text: string, level: 1 | 2 | 3, align: 'left' | 'center' | null = null): ColumnLeaf => ({ id: newBlockId(), type: 'heading', text, html: '', level, align, color: null })
const paragraph = (text: string, align: 'left' | 'center' | null = null, color: string | null = null): ColumnLeaf => ({ id: newBlockId(), type: 'paragraph', text, html: '', align, color })
const button = (label: string, align: 'left' | 'center' | null = null): ColumnLeaf => ({ id: newBlockId(), type: 'button', label, href: '', align, fullWidth: false })
const image = (width: number, alt = ''): ColumnLeaf => ({ id: newBlockId(), type: 'image', assetId: null, src: '', alt, href: '', width, height: 0, align: 'center', radius: 0 })

export const SECTIONS: Section[] = [
  {
    id: 'header',
    label: 'Header',
    description: 'View-in-browser link, logo and a rule',
    icon: AppWindow,
    make: () => [
      { id: newBlockId(), type: 'paragraph', text: 'View in browser', html: '<a href="{{webVersionUrl}}">View in browser</a>', align: 'center', color: '#71717a' },
      { id: newBlockId(), type: 'logo', assetId: null, src: '', alt: 'Logo', href: '', width: 140, height: 0, align: 'center' },
      { id: newBlockId(), type: 'divider' },
    ],
  },
  {
    id: 'hero',
    label: 'Hero',
    description: 'Big headline, intro, button and image',
    icon: LayoutTemplate,
    make: () => [
      heading('The one thing this email is about', 1, 'center'),
      paragraph('One or two sentences that tell the reader why it matters to them.', 'center'),
      button('Find out more', 'center'),
      { id: newBlockId(), type: 'spacer', height: 16 },
      image(600, 'Hero image'),
    ],
  },
  {
    id: 'article',
    label: 'Article',
    description: 'Image, headline, text and a link',
    icon: Newspaper,
    make: () => [image(600, 'Article image'), heading('Article headline', 2), paragraph('A short summary of the story. Keep it to a few lines and let the button take readers to the rest.'), button('Read more')],
  },
  {
    id: 'features',
    label: 'Three features',
    description: 'Three columns with image, title and text',
    icon: Columns3,
    make: () => [
      {
        id: newBlockId(),
        type: 'columns',
        ratio: 'equal',
        gap: 24,
        columns: ['Fast', 'Simple', 'Reliable'].map((title) => ({ blocks: [image(160, title), heading(title, 3, 'center'), paragraph('A sentence on what this means for the reader.', 'center')] })),
      },
    ],
  },
  {
    id: 'products',
    label: 'Two products',
    description: 'Side by side with a button each',
    icon: ShoppingBag,
    make: () => [
      {
        id: newBlockId(),
        type: 'columns',
        ratio: 'equal',
        gap: 24,
        columns: ['Product one', 'Product two'].map((title) => ({ blocks: [image(260, title), heading(title, 3), paragraph('What it is and who it is for.'), button('Shop now')] })),
      },
    ],
  },
  {
    id: 'testimonial',
    label: 'Testimonial',
    description: 'A customer quote on a tinted band',
    icon: Quote,
    make: () => [
      { ...paragraph('“Put a short quote from a happy customer here. Specific beats glowing.”', 'center'), layout: band({ paddingTop: 24 }) },
      { ...paragraph('— Name, Company', 'center', '#71717a'), layout: band({ paddingBottom: 24 }) },
    ],
  },
  {
    id: 'cta',
    label: 'Call to action',
    description: 'Headline and button on a tinted band',
    icon: Megaphone,
    make: () => [
      { ...heading('Ready to get started?', 2, 'center'), layout: band({ paddingTop: 32 }) },
      { ...paragraph('Say what happens when they click, and what it costs them.', 'center'), layout: band() },
      { ...button('Get started', 'center'), layout: band({ paddingBottom: 32 }) },
    ],
  },
  {
    id: 'footer',
    label: 'Footer',
    description: 'Social links and an unsubscribe line',
    icon: PanelBottom,
    make: () => [
      { id: newBlockId(), type: 'divider' },
      { id: newBlockId(), type: 'social', align: 'center', links: [{ platform: 'facebook', href: '' }, { platform: 'instagram', href: '' }, { platform: 'linkedin', href: '' }] },
      {
        id: newBlockId(),
        type: 'paragraph',
        text: 'You receive this email because you signed up. Unsubscribe',
        html: 'You receive this email because you signed up. <a href="{{unsubscribeUrl}}">Unsubscribe</a>',
        align: 'center',
        color: '#71717a',
      },
    ],
  },
]
