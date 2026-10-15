import {
  button,
  columns,
  divider,
  eyebrow,
  footer,
  heading,
  image,
  imageRow,
  link,
  logoRow,
  mediaObject,
  outlineButton,
  panel,
  paragraph,
  placeholderImage,
  row,
  small,
  spacer,
  subheading,
} from './blocks'
import { SERIF_THEME, type CatalogTheme } from './theme'
import type { CatalogCategory, CatalogTemplateType } from './types'

/**
 * The stock templates. Each one owns its copy, its plain-text alternative and its sample data; the
 * HTML comes out of ./blocks so every entry is table-based, inline-styled and Outlook-safe.
 *
 * Variables follow the campaign conventions in lib/campaigns/content.ts and lib/campaigns/sample.ts:
 * `{{contact.*}}` for the recipient, `{{unsubscribeUrl}}` for the one-click link. Everything else
 * is ordinary copy the sender edits, which is how Mailchimp's own stock templates read.
 */
export type CatalogDefinition = {
  id: string
  name: string
  category: CatalogCategory
  templateType: CatalogTemplateType
  subject: string
  preheader: string
  /** Theme deviations from DEFAULT_THEME — kept small so Apply Brand Kit stays predictable. */
  overrides?: Partial<CatalogTheme>
  sampleData: Record<string, unknown>
  text: string
  rows: (t: CatalogTheme) => string
}

const COMPANY = { name: 'Nordlys Supply', address: 'Storgata 12, 0155 Oslo, Norway', url: 'https://example.com' }
const CONTACT = { firstName: 'Ola', lastName: 'Nordmann', email: 'ola@example.com' }
const BASE = { contact: CONTACT, company: COMPANY, unsubscribeUrl: '#' }

const FOOTER_TEXT = `{{company.name}} · {{company.address}}\nYou are receiving this email because you subscribed to updates from {{company.name}}.\nUnsubscribe: {{unsubscribeUrl}}`

const img = placeholderImage
const join = (...parts: string[]) => parts.join('')

/** Five filled stars, drawn as text so no image can be blocked. */
const stars = (t: CatalogTheme) => `<p style="margin:0 0 6px;font-family:${t.bodyFont};font-size:18px;letter-spacing:3px;color:${t.accent};">★★★★★</p>`

export const CATALOG_DEFINITIONS: CatalogDefinition[] = [
  {
    id: 'product-spotlight',
    name: 'Product spotlight',
    category: 'sell-products',
    templateType: 'themed',
    subject: '{{product.name}} just landed',
    preheader: 'One product, everything you need to know about it.',
    sampleData: {
      ...BASE,
      product: { name: 'Fjord Rain Shell', tagline: 'A three-layer shell that packs down to the size of a paperback.', price: '2 490 kr', url: 'https://example.com/shop/rain-shell', imageUrl: img('Product photo', 600, 360) },
    },
    text: `NEW ARRIVAL\n\n{{product.name}}\n{{product.tagline}}\n\n{{product.price}}\n\nShop now: {{product.url}}\n\nWhy you will like it\n- Weighs 310 g, packs into its own pocket\n- Fully taped seams, 20k waterproof rating\n- Free returns within 60 days\n\n${FOOTER_TEXT}`,
    rows: (t) =>
      join(
        logoRow(t),
        imageRow('{{product.imageUrl}}', '{{product.name}}', { height: 360 }),
        row(
          join(
            eyebrow(t, 'New arrival'),
            heading(t, '{{product.name}}'),
            paragraph(t, '{{product.tagline}}'),
            `<p style="margin:0 0 22px;font-family:${t.headingFont};font-size:22px;font-weight:bold;color:${t.heading};">{{product.price}}</p>`,
            button(t, 'Shop now', '{{product.url}}'),
          ),
          { padding: '28px 32px 4px' },
        ),
        divider(t, '28px 32px'),
        row(subheading(t, 'Why you will like it')),
        columns([
          join(small(t, '<strong>310 g</strong>'), small(t, 'Packs into its own chest pocket.')),
          join(small(t, '<strong>20k / 20k</strong>'), small(t, 'Fully taped seams, built for Bergen.')),
          join(small(t, '<strong>60 days</strong>'), small(t, 'Free returns, no questions asked.')),
        ]),
        spacer(28),
        footer(t),
      ),
  },
  {
    id: 'the-lookbook',
    name: 'The lookbook',
    category: 'sell-products',
    templateType: 'themed',
    subject: 'The new lookbook is here',
    preheader: 'Four looks, styled and ready to shop.',
    overrides: SERIF_THEME,
    sampleData: {
      ...BASE,
      looks: [
        { title: 'Look 01 — Harbour', caption: 'Oiled canvas over merino, for mornings that cannot decide.', url: 'https://example.com/looks/1', imageUrl: img('Look 01', 536, 360) },
        { title: 'Look 02 — Tundra', caption: 'A quilted liner, a wide trouser and boots that take salt.', url: 'https://example.com/looks/2', imageUrl: img('Look 02', 536, 360) },
        { title: 'Look 03 — Studio', caption: 'Washed poplin, straight cuts, nothing to iron.', url: 'https://example.com/looks/3', imageUrl: img('Look 03', 536, 360) },
      ],
    },
    text: `THE LOOKBOOK\n\nHi {{contact.firstName}}, four looks from the new season — styled, photographed and ready to shop.\n\n{{#each looks}}{{title}}\n{{caption}}\nShop this look: {{url}}\n\n{{/each}}See the full lookbook: {{company.url}}\n\n${FOOTER_TEXT}`,
    rows: (t) =>
      join(
        logoRow(t),
        row(join(eyebrow(t, 'Lookbook', t.muted), heading(t, 'The new season, styled', { size: 32, align: 'center' }), paragraph(t, 'Hi {{contact.firstName}}, four looks photographed in Lofoten last month. Every piece links straight to the shop.', { align: 'center' })), {
          padding: '8px 32px 24px',
          align: 'center',
        }),
        row(
          `{{#each looks}}<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td style="padding:0 0 10px;">${image('{{imageUrl}}', '{{title}}', 536, 360)}</td></tr><tr><td style="padding:0 0 6px;">${subheading(t, '{{title}}')}</td></tr><tr><td style="padding:0 0 28px;">${paragraph(t, '{{caption}}', { margin: '0 0 8px' })}${small(t, `${link(t, 'Shop this look', '{{url}}')}`)}</td></tr></table>{{/each}}`,
        ),
        row(outlineButton(t, 'See the full lookbook', '{{company.url}}', { align: 'center' }), { align: 'center' }),
        spacer(32),
        footer(t),
      ),
  },
  {
    id: 'flash-sale',
    name: 'Flash sale',
    category: 'sell-products',
    templateType: 'themed',
    subject: '{{sale.discount}} off — {{sale.hours}} hours only',
    preheader: 'Use the code at checkout. It expires {{sale.endsAt}}.',
    overrides: { accent: '#c0392b', page: '#1b1b1b' },
    sampleData: {
      ...BASE,
      sale: { discount: '30%', hours: '48', code: 'FLASH30', endsAt: 'Sunday at midnight', url: 'https://example.com/sale' },
      picks: [
        { name: 'Fjord Rain Shell', price: '1 743 kr', was: '2 490 kr', imageUrl: img('Pick 1', 244, 244) },
        { name: 'Tundra Liner', price: '1 253 kr', was: '1 790 kr', imageUrl: img('Pick 2', 244, 244) },
      ],
    },
    text: `{{sale.hours}} HOURS ONLY\n\n{{sale.discount}} off everything\n\nCode: {{sale.code}} — ends {{sale.endsAt}}.\n\nShop the sale: {{sale.url}}\n\nStaff picks\n{{#each picks}}- {{name}} — {{price}} (was {{was}})\n{{/each}}\nDiscount applies at checkout. Cannot be combined with other offers.\n\n${FOOTER_TEXT}`,
    rows: (t) =>
      join(
        row(join(eyebrow(t, '{{sale.hours}} hours only', t.accentText), heading(t, '{{sale.discount}} off everything', { size: 34, align: 'center', color: t.accentText, margin: '0' })), { padding: '32px', bg: t.accent, align: 'center' }),
        row(paragraph(t, 'Hi {{contact.firstName}} — our twice-yearly clear-out starts now. Everything in the shop, including the new season.', { align: 'center' }), { padding: '28px 32px 4px', align: 'center' }),
        panel(
          t,
          join(
            small(t, 'Your code', { align: 'center' }),
            `<p style="margin:0 0 4px;font-family:${t.bodyFont};font-size:26px;font-weight:bold;letter-spacing:4px;color:${t.heading};text-align:center;">{{sale.code}}</p>`,
            small(t, 'Ends {{sale.endsAt}}', { align: 'center' }),
          ),
        ),
        row(button(t, 'Shop the sale', '{{sale.url}}', { align: 'center' }), { padding: '24px 32px 4px', align: 'center' }),
        divider(t),
        row(subheading(t, 'Staff picks')),
        columns([
          join(image('{{picks.0.imageUrl}}', '{{picks.0.name}}', 244, 244), small(t, '<strong>{{picks.0.name}}</strong>'), small(t, '{{picks.0.price}} <span style="text-decoration:line-through;">{{picks.0.was}}</span>')),
          join(image('{{picks.1.imageUrl}}', '{{picks.1.name}}', 244, 244), small(t, '<strong>{{picks.1.name}}</strong>'), small(t, '{{picks.1.price}} <span style="text-decoration:line-through;">{{picks.1.was}}</span>')),
        ]),
        row(small(t, 'Discount applies automatically at checkout. Cannot be combined with other offers.')),
        spacer(24),
        footer(t),
      ),
  },
  {
    id: 'social-proof-reviews',
    name: 'Social proof & reviews',
    category: 'sell-products',
    templateType: 'themed',
    subject: '{{rating.count}} people rated it {{rating.average}}',
    preheader: 'What customers say after a winter of wearing it.',
    sampleData: {
      ...BASE,
      rating: { average: '4.8 / 5', count: '1 240' },
      reviews: [
        { quote: 'Wore it every day through a Bergen November and stayed dry. The hood actually fits over a helmet.', author: 'Marit H.', product: 'Fjord Rain Shell' },
        { quote: 'I bought one, then bought two more for my parents. That is the whole review.', author: 'Jonas B.', product: 'Tundra Liner' },
        { quote: 'Support swapped a size for me in two days, no shipping cost. Rare these days.', author: 'Ingrid S.', product: 'Harbour Trouser' },
      ],
      cta: { url: 'https://example.com/reviews' },
    },
    text: `RATED {{rating.average}} BY {{rating.count}} CUSTOMERS\n\nDo not take our word for it\n\n{{#each reviews}}"{{quote}}"\n— {{author}}, on the {{product}}\n\n{{/each}}Read all reviews: {{cta.url}}\n\n${FOOTER_TEXT}`,
    rows: (t) =>
      join(
        logoRow(t),
        row(join(stars(t), eyebrow(t, 'Rated {{rating.average}} by {{rating.count}} customers', t.muted), heading(t, 'Do not take our word for it', { size: 30, align: 'center' })), { padding: '8px 32px 20px', align: 'center' }),
        row(
          `{{#each reviews}}<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td style="padding:0 0 20px;"><table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td width="4" bgcolor="${t.accent}" style="width:4px;background-color:${t.accent};font-size:0;line-height:0;">&nbsp;</td><td style="padding:0 0 0 18px;">${paragraph(t, '“{{quote}}”', { margin: '0 0 8px' })}${small(t, '<strong>{{author}}</strong> · on the {{product}}')}</td></tr></table></td></tr></table>{{/each}}`,
        ),
        panel(t, join(subheading(t, '98% would buy again', { align: 'center' }), small(t, 'Measured across 1 240 verified purchases in the last twelve months.', { align: 'center' }))),
        row(button(t, 'Read all reviews', '{{cta.url}}', { align: 'center' }), { padding: '24px 32px 0', align: 'center' }),
        spacer(28),
        footer(t),
      ),
  },
  {
    id: 'cross-category-merchandising',
    name: 'Cross-category merchandising',
    category: 'sell-products',
    templateType: 'themed',
    subject: 'Picked for you across the shop',
    preheader: 'Four departments, one email. Start anywhere.',
    sampleData: {
      ...BASE,
      categories: [
        { name: 'Outerwear', blurb: 'Shells, liners and the parka that sold out twice last winter.', url: 'https://example.com/outerwear', imageUrl: img('Outerwear', 168, 168) },
        { name: 'Knitwear', blurb: 'Norwegian wool, spun in Tingvoll and knitted in Oslo.', url: 'https://example.com/knitwear', imageUrl: img('Knitwear', 168, 168) },
        { name: 'Footwear', blurb: 'Resoleable boots and the trail runner we finally restocked.', url: 'https://example.com/footwear', imageUrl: img('Footwear', 168, 168) },
        { name: 'Home', blurb: 'Blankets, enamelware and a kettle that whistles properly.', url: 'https://example.com/home', imageUrl: img('Home', 168, 168) },
      ],
    },
    text: `SHOP BY DEPARTMENT\n\nHi {{contact.firstName}}, you have been reading about outerwear — here is what sits next to it.\n\n{{#each categories}}{{name}}\n{{blurb}}\nBrowse: {{url}}\n\n{{/each}}${FOOTER_TEXT}`,
    rows: (t) =>
      join(
        logoRow(t),
        row(join(eyebrow(t, 'Shop by department'), heading(t, 'Picked for you, {{contact.firstName}}'), paragraph(t, 'You have been reading about outerwear. Here is what sits next to it on the shelf.')), { padding: '4px 32px 20px' }),
        row(
          `{{#each categories}}<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td style="padding:0 0 22px;">${mediaObject(image('{{imageUrl}}', '{{name}}', 168, 168), join(subheading(t, '{{name}}'), paragraph(t, '{{blurb}}', { size: 15, margin: '0 0 8px' }), small(t, `${link(t, 'Browse {{name}}', '{{url}}')}`)), { imageWidth: 168 })}</td></tr></table>{{/each}}`,
        ),
        divider(t, '0 32px 24px'),
        row(small(t, 'Seeing the wrong departments? Update what you hear about in your {{company.name}} preferences.')),
        spacer(16),
        footer(t),
      ),
  },
  {
    id: 'new-seasonal-drop',
    name: 'New seasonal drop',
    category: 'seasonal',
    templateType: 'themed',
    subject: 'The {{drop.season}} drop is live',
    preheader: '{{drop.name}} — made in small runs, gone quickly.',
    overrides: { accent: '#4a5d3a', panel: '#eef0e9', page: '#e9ebe4' },
    sampleData: {
      ...BASE,
      drop: { season: 'autumn', name: 'Rust & Stone', url: 'https://example.com/drop/autumn', imageUrl: img('Seasonal hero', 600, 340) },
      products: [
        { name: 'Rust Cardigan', price: '1 890 kr', imageUrl: img('Item 1', 244, 280) },
        { name: 'Stone Overshirt', price: '1 290 kr', imageUrl: img('Item 2', 244, 280) },
      ],
    },
    text: `THE {{drop.season}} DROP\n\n{{drop.name}}\n\nTwenty-two pieces in muted rust and wet stone, cut for layering and made in runs of two hundred.\n\nShop the drop: {{drop.url}}\n\n{{#each products}}- {{name}} — {{price}}\n{{/each}}\nDrops go live to subscribers twelve hours early. That is you.\n\n${FOOTER_TEXT}`,
    rows: (t) =>
      join(
        logoRow(t),
        imageRow('{{drop.imageUrl}}', 'The {{drop.season}} drop', { height: 340 }),
        row(join(eyebrow(t, 'The {{drop.season}} drop'), heading(t, '{{drop.name}}', { size: 32 }), paragraph(t, 'Twenty-two pieces in muted rust and wet stone, cut for layering. Made in runs of two hundred, so sizes go fast.'), button(t, 'Shop the drop', '{{drop.url}}')), {
          padding: '28px 32px 4px',
        }),
        divider(t),
        row(subheading(t, 'Two to start with')),
        columns([
          join(image('{{products.0.imageUrl}}', '{{products.0.name}}', 244, 280), small(t, '<strong>{{products.0.name}}</strong>'), small(t, '{{products.0.price}}')),
          join(image('{{products.1.imageUrl}}', '{{products.1.name}}', 244, 280), small(t, '<strong>{{products.1.name}}</strong>'), small(t, '{{products.1.price}}')),
        ]),
        panel(t, small(t, 'Drops go live to subscribers twelve hours before anyone else. That is you.', { align: 'center' })),
        spacer(28),
        footer(t),
      ),
  },
  {
    id: 'holiday-gift-guide',
    name: 'Holiday gift guide',
    category: 'seasonal',
    templateType: 'themed',
    subject: 'Gifts by price, sorted for you',
    preheader: 'Three price bands, no guessing.',
    overrides: { accent: '#8c2f39', panel: '#f6eeee' },
    sampleData: {
      ...BASE,
      tiers: [
        { label: 'Under 500 kr', blurb: 'Wool socks, enamel mugs and the pocket knife.', url: 'https://example.com/gifts/500', imageUrl: img('Under 500', 164, 164) },
        { label: 'Under 1 500 kr', blurb: 'Knitwear, the canvas tote and the kettle.', url: 'https://example.com/gifts/1500', imageUrl: img('Under 1500', 164, 164) },
        { label: 'The big one', blurb: 'The parka. Gift-wrapped, delivered before the 23rd.', url: 'https://example.com/gifts/parka', imageUrl: img('Big one', 164, 164) },
      ],
      shipping: { cutoff: '18 December' },
    },
    text: `GIFT GUIDE\n\nSorted by price, so you can stop scrolling\n\n{{#each tiers}}{{label}}\n{{blurb}}\nBrowse: {{url}}\n\n{{/each}}Order by {{shipping.cutoff}} for delivery before the holidays.\n\n${FOOTER_TEXT}`,
    rows: (t) =>
      join(
        logoRow(t),
        row(join(eyebrow(t, 'Gift guide'), heading(t, 'Sorted by price, so you can stop scrolling', { size: 28, align: 'center' })), { padding: '4px 32px 22px', align: 'center' }),
        columns([
          join(image('{{tiers.0.imageUrl}}', '{{tiers.0.label}}', 164, 164), small(t, '<strong>{{tiers.0.label}}</strong>'), small(t, '{{tiers.0.blurb}}'), small(t, link(t, 'Browse', '{{tiers.0.url}}'))),
          join(image('{{tiers.1.imageUrl}}', '{{tiers.1.label}}', 164, 164), small(t, '<strong>{{tiers.1.label}}</strong>'), small(t, '{{tiers.1.blurb}}'), small(t, link(t, 'Browse', '{{tiers.1.url}}'))),
          join(image('{{tiers.2.imageUrl}}', '{{tiers.2.label}}', 164, 164), small(t, '<strong>{{tiers.2.label}}</strong>'), small(t, '{{tiers.2.blurb}}'), small(t, link(t, 'Browse', '{{tiers.2.url}}'))),
        ], { gap: 22 }),
        spacer(24),
        panel(t, join(subheading(t, 'Order by {{shipping.cutoff}}', { align: 'center' }), small(t, 'Anything ordered by then arrives before the holidays, gift-wrapped if you ask at checkout.', { align: 'center' }))),
        row(button(t, 'Open the full guide', '{{company.url}}', { align: 'center' }), { padding: '24px 32px 0', align: 'center' }),
        spacer(28),
        footer(t),
      ),
  },
  {
    id: 'post-purchase-tips',
    name: 'Post-purchase tips',
    category: 'transactional',
    templateType: 'basic',
    subject: 'Getting the most out of your {{product.name}}',
    preheader: 'Three things worth knowing in the first week.',
    sampleData: {
      ...BASE,
      order: { number: 'NS-10492' },
      product: { name: 'Fjord Rain Shell', imageUrl: img('Your item', 168, 168) },
      tips: [
        { title: 'Wash it more than you think', body: 'Dirt ruins the water repellency faster than washing does. Use a technical detergent, no softener, then tumble low to reactivate the finish.' },
        { title: 'Re-proof once a season', body: 'When water stops beading on the shoulders, spray-on proofing brings it back. One can lasts about three garments.' },
        { title: 'Keep the hood cord', body: 'The spare toggle is in the inside pocket. People lose it, then write to us about it.' },
      ],
      support: { url: 'https://example.com/help' },
    },
    text: `Order {{order.number}}\n\nHi {{contact.firstName}}, your {{product.name}} shipped. Three things worth knowing in the first week.\n\n{{#each tips}}{{title}}\n{{body}}\n\n{{/each}}Questions? We answer every message: {{support.url}}\n\n${FOOTER_TEXT}`,
    rows: (t) =>
      join(
        logoRow(t),
        row(join(small(t, 'Order {{order.number}}'), heading(t, 'Getting the most out of it', { size: 26 }), paragraph(t, 'Hi {{contact.firstName}}, your {{product.name}} is on its way. Three things worth knowing in the first week.')), { padding: '4px 32px 20px' }),
        row(mediaObject(image('{{product.imageUrl}}', '{{product.name}}', 168, 168), join(subheading(t, '{{product.name}}'), small(t, 'Shipped · order {{order.number}}')), { imageWidth: 168 })),
        divider(t),
        row(
          `{{#each tips}}<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td style="padding:0 0 18px;">${subheading(t, '{{title}}', { size: 17 })}${paragraph(t, '{{body}}', { size: 15, margin: '0' })}</td></tr></table>{{/each}}`,
        ),
        panel(t, join(small(t, '<strong>Something not right?</strong>'), small(t, 'Reply to this email, or open a case at {{support.url}}. A person reads every message.'))),
        spacer(28),
        footer(t),
      ),
  },
  {
    id: 'order-confirmation',
    name: 'Order confirmation',
    category: 'transactional',
    templateType: 'basic',
    subject: 'Order {{order.number}} is confirmed',
    preheader: 'Here is your receipt and what happens next.',
    sampleData: {
      ...BASE,
      order: {
        number: 'NS-10492',
        date: '2026-10-07',
        subtotal: '2 490 kr',
        shipping: '0 kr',
        total: '2 490 kr',
        url: 'https://example.com/orders/NS-10492',
        address: 'Ola Nordmann\nStorgata 12\n0155 Oslo\nNorway',
        items: [
          { name: 'Fjord Rain Shell — M / Slate', qty: '1', price: '2 490 kr' },
          { name: 'Spare hood toggle', qty: '1', price: '0 kr' },
        ],
      },
    },
    text: `Order {{order.number}} is confirmed\n\nThanks {{contact.firstName}} — placed {{formatDate order.date 'd MMMM yyyy'}}.\n\n{{#each order.items}}{{qty}} x {{name}} — {{price}}\n{{/each}}\nSubtotal: {{order.subtotal}}\nShipping: {{order.shipping}}\nTotal: {{order.total}}\n\nShipping to:\n{{order.address}}\n\nTrack your order: {{order.url}}\n\n${FOOTER_TEXT}`,
    rows: (t) =>
      join(
        logoRow(t),
        row(join(heading(t, 'Order {{order.number}} is confirmed', { size: 24 }), paragraph(t, 'Thanks {{contact.firstName}} — we have your order from {{formatDate order.date \'d MMMM yyyy\'}} and it is being picked now.')), { padding: '4px 32px 18px' }),
        row(
          `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td style="padding:0 0 8px;border-bottom:1px solid ${t.border};font-family:${t.bodyFont};font-size:12px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:${t.muted};">Item</td><td align="right" style="padding:0 0 8px;border-bottom:1px solid ${t.border};font-family:${t.bodyFont};font-size:12px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:${t.muted};">Qty</td><td align="right" style="padding:0 0 8px;border-bottom:1px solid ${t.border};font-family:${t.bodyFont};font-size:12px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:${t.muted};">Price</td></tr>{{#each order.items}}<tr><td style="padding:12px 0;border-bottom:1px solid ${t.border};font-family:${t.bodyFont};font-size:15px;color:${t.text};">{{name}}</td><td align="right" style="padding:12px 0;border-bottom:1px solid ${t.border};font-family:${t.bodyFont};font-size:15px;color:${t.text};">{{qty}}</td><td align="right" style="padding:12px 0;border-bottom:1px solid ${t.border};font-family:${t.bodyFont};font-size:15px;color:${t.text};">{{price}}</td></tr>{{/each}}<tr><td colspan="2" style="padding:12px 0 0;font-family:${t.bodyFont};font-size:15px;color:${t.muted};">Subtotal</td><td align="right" style="padding:12px 0 0;font-family:${t.bodyFont};font-size:15px;color:${t.text};">{{order.subtotal}}</td></tr><tr><td colspan="2" style="padding:4px 0 0;font-family:${t.bodyFont};font-size:15px;color:${t.muted};">Shipping</td><td align="right" style="padding:4px 0 0;font-family:${t.bodyFont};font-size:15px;color:${t.text};">{{order.shipping}}</td></tr><tr><td colspan="2" style="padding:10px 0 0;font-family:${t.headingFont};font-size:17px;font-weight:bold;color:${t.heading};">Total</td><td align="right" style="padding:10px 0 0;font-family:${t.headingFont};font-size:17px;font-weight:bold;color:${t.heading};">{{order.total}}</td></tr></table>`,
        ),
        row(button(t, 'Track your order', '{{order.url}}'), { padding: '24px 32px 4px' }),
        divider(t),
        row(join(subheading(t, 'Shipping to', { size: 16 }), `<p style="margin:0;font-family:${t.bodyFont};font-size:15px;line-height:24px;color:${t.text};white-space:pre-line;">{{order.address}}</p>`)),
        spacer(28),
        footer(t),
      ),
  },
  {
    id: 'welcome-first-steps',
    name: 'Welcome — first steps',
    category: 'welcome',
    templateType: 'themed',
    subject: 'Welcome, {{contact.firstName}}',
    preheader: 'Three short steps and you are set up.',
    sampleData: { ...BASE, cta: { url: 'https://example.com/start' }, perks: { code: 'WELCOME10' } },
    text: `WELCOME\n\nGlad you are here, {{contact.firstName}}\n\n1. Tell us your size — we stop showing you what we cannot ship.\n2. Pick your departments — outerwear, knitwear, footwear, home.\n3. Use {{perks.code}} for 10% off your first order.\n\nSet up your profile: {{cta.url}}\n\nWe send one email a week. Two in December. Never more.\n\n${FOOTER_TEXT}`,
    rows: (t) =>
      join(
        logoRow(t),
        row(join(eyebrow(t, 'Welcome'), heading(t, 'Glad you are here, {{contact.firstName}}', { size: 30, align: 'center' }), paragraph(t, 'You are on the list. Three short steps and the emails you get will actually be about things in your size.', { align: 'center' })), {
          padding: '4px 32px 22px',
          align: 'center',
        }),
        row(button(t, 'Set up your profile', '{{cta.url}}', { align: 'center' }), { padding: '0 32px 28px', align: 'center' }),
        divider(t, '0 32px 26px'),
        columns([
          join(`<p style="margin:0 0 6px;font-family:${t.headingFont};font-size:24px;font-weight:bold;color:${t.accent};">1</p>`, small(t, '<strong>Your size</strong>'), small(t, 'So we stop showing you what we cannot ship.')),
          join(`<p style="margin:0 0 6px;font-family:${t.headingFont};font-size:24px;font-weight:bold;color:${t.accent};">2</p>`, small(t, '<strong>Your departments</strong>'), small(t, 'Outerwear, knitwear, footwear, home.')),
          join(`<p style="margin:0 0 6px;font-family:${t.headingFont};font-size:24px;font-weight:bold;color:${t.accent};">3</p>`, small(t, '<strong>Your 10% off</strong>'), small(t, 'Code {{perks.code}} on your first order.')),
        ], { gap: 22 }),
        spacer(26),
        panel(t, join(subheading(t, 'How often we write', { size: 16, align: 'center' }), small(t, 'One email a week. Two in December. You can change that any time from the footer below.', { align: 'center' }))),
        spacer(28),
        footer(t),
      ),
  },
  {
    id: 'monthly-newsletter',
    name: 'Monthly newsletter',
    category: 'newsletter',
    templateType: 'basic',
    subject: '{{issue.month}} notes from {{company.name}}',
    preheader: 'Issue {{issue.number}} — three stories and one recommendation.',
    sampleData: {
      ...BASE,
      issue: { number: '24', month: 'October' },
      stories: [
        { title: 'Where the wool comes from', excerpt: 'We spent two days at the spinnery in Tingvoll watching a fleece become yarn. It takes eleven steps and one very old machine.', url: 'https://example.com/journal/wool', imageUrl: img('Story 1', 168, 140) },
        { title: 'Repair, not replace', excerpt: 'Our repair desk fixed 412 garments last year. Here is what breaks most often, and what that taught us about stitching.', url: 'https://example.com/journal/repair', imageUrl: img('Story 2', 168, 140) },
        { title: 'Reader question: layering', excerpt: 'How many layers is too many? Short answer: three. Longer answer, with a diagram, inside.', url: 'https://example.com/journal/layering', imageUrl: img('Story 3', 168, 140) },
      ],
    },
    text: `{{company.name}} — Issue {{issue.number}}, {{issue.month}}\n\nHi {{contact.firstName}}, three stories this month.\n\n{{#each stories}}{{title}}\n{{excerpt}}\nRead more: {{url}}\n\n{{/each}}Thanks for reading.\n\n${FOOTER_TEXT}`,
    rows: (t) =>
      join(
        row(
          `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td style="font-family:${t.headingFont};font-size:18px;font-weight:bold;letter-spacing:1px;color:${t.heading};">{{company.name}}</td><td align="right" style="font-family:${t.bodyFont};font-size:12px;color:${t.muted};">Issue {{issue.number}} · {{issue.month}}</td></tr></table>`,
          { padding: '28px 32px 16px' },
        ),
        divider(t, '0 32px 24px'),
        row(join(heading(t, 'Notes from the workshop', { size: 26 }), paragraph(t, 'Hi {{contact.firstName}}, three stories this month and one recommendation at the end.'))),
        row(
          `{{#each stories}}<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td style="padding:0 0 24px;">${mediaObject(image('{{imageUrl}}', '{{title}}', 168, 140), join(subheading(t, '{{title}}', { size: 17 }), paragraph(t, '{{excerpt}}', { size: 15, margin: '0 0 8px' }), small(t, `${link(t, 'Read more', '{{url}}')}`)), { imageWidth: 168 })}</td></tr></table>{{/each}}`,
        ),
        panel(t, join(small(t, '<strong>One recommendation</strong>'), small(t, 'The Woollen Mills of Norway, by Ingrid Hals. Out of print, but the library has it.'))),
        spacer(28),
        footer(t),
      ),
  },
  {
    id: 'product-announcement',
    name: 'We shipped something new',
    category: 'announce',
    templateType: 'themed',
    subject: '{{release.name}} is live',
    preheader: 'What changed, and what it means for you.',
    overrides: { accent: '#2d4ea8' },
    sampleData: {
      ...BASE,
      release: { name: 'Repair Desk', version: '2.0', url: 'https://example.com/repair-desk', imageUrl: img('Announcement', 600, 300) },
      highlights: [
        { title: 'Book a repair online', body: 'Pick a garment, describe the damage, print a label. No email thread.' },
        { title: 'Track the queue', body: 'See where your garment is, from received to stitched to posted back.' },
        { title: 'Free for the first year', body: 'Anything bought from us is repaired free in its first twelve months.' },
      ],
      changelog: { url: 'https://example.com/changelog' },
    },
    text: `NEW\n\n{{release.name}} {{release.version}} is live\n\n{{#each highlights}}{{title}}\n{{body}}\n\n{{/each}}Try it: {{release.url}}\nFull changelog: {{changelog.url}}\n\n${FOOTER_TEXT}`,
    rows: (t) =>
      join(
        logoRow(t),
        row(join(eyebrow(t, 'New'), heading(t, '{{release.name}} {{release.version}} is live', { size: 30 }), paragraph(t, 'Hi {{contact.firstName}} — the thing most of you asked for after last winter. It is live today, for everyone.')), { padding: '4px 32px 20px' }),
        imageRow('{{release.imageUrl}}', '{{release.name}}', { height: 300 }),
        row(button(t, 'Try it now', '{{release.url}}'), { padding: '26px 32px 4px' }),
        divider(t),
        row(
          `{{#each highlights}}<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td width="26" valign="top" style="font-family:Helvetica,Arial,sans-serif;font-size:16px;color:${t.accent};padding:0 0 16px;">&#9679;</td><td valign="top" style="padding:0 0 16px;">${subheading(t, '{{title}}', { size: 16 })}${paragraph(t, '{{body}}', { size: 15, margin: '0' })}</td></tr></table>{{/each}}`,
        ),
        row(small(t, `Prefer the detail? ${link(t, 'Read the full changelog', '{{changelog.url}}')}.`)),
        spacer(24),
        footer(t),
      ),
  },
  {
    id: 'event-invitation',
    name: 'You are invited',
    category: 'invite-to-event',
    templateType: 'themed',
    subject: '{{event.name}} — {{event.date}}',
    preheader: 'Twenty seats, one evening, no slides.',
    overrides: { accent: '#1f6f5c', panel: '#eaf1ee' },
    sampleData: {
      ...BASE,
      event: { name: 'Mending Night', date: 'Thursday 14 November', time: '18:00 – 21:00', venue: 'The workshop', address: 'Storgata 12, Oslo', url: 'https://example.com/events/mending-night', imageUrl: img('Event', 600, 280) },
      agenda: [
        { time: '18:00', what: 'Doors, coffee, bring the garment' },
        { time: '18:30', what: 'Darning and patching, taught by Kari' },
        { time: '20:00', what: 'Open bench — our tools, your project' },
      ],
    },
    text: `YOU ARE INVITED\n\n{{event.name}}\n{{event.date}}, {{event.time}}\n{{event.venue}} — {{event.address}}\n\nBring something torn. We supply thread, needles, patches and someone who knows what they are doing.\n\nReserve a seat: {{event.url}}\n\n{{#each agenda}}{{time}} — {{what}}\n{{/each}}\n${FOOTER_TEXT}`,
    rows: (t) =>
      join(
        logoRow(t),
        row(join(eyebrow(t, 'You are invited'), heading(t, '{{event.name}}', { size: 32, align: 'center' })), { padding: '4px 32px 18px', align: 'center' }),
        imageRow('{{event.imageUrl}}', '{{event.name}}', { height: 280 }),
        panel(
          t,
          `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td class="stack" valign="top" style="padding:0 0 6px;">${small(t, '<strong>When</strong>')}${small(t, '{{event.date}}<br />{{event.time}}')}</td><td class="stack" valign="top" style="padding:0 0 6px;">${small(t, '<strong>Where</strong>')}${small(t, '{{event.venue}}<br />{{event.address}}')}</td></tr></table>`,
          { padding: '26px 32px 0' },
        ),
        row(join(paragraph(t, 'Bring something torn. We supply thread, needles, patches and someone who knows what they are doing. Twenty seats, no slides.'), button(t, 'Reserve a seat', '{{event.url}}')), { padding: '24px 32px 4px' }),
        divider(t),
        row(subheading(t, 'The evening')),
        row(
          `{{#each agenda}}<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td width="70" valign="top" style="padding:0 0 10px;font-family:Helvetica,Arial,sans-serif;font-size:15px;font-weight:bold;color:${t.accent};">{{time}}</td><td valign="top" style="padding:0 0 10px;font-family:Helvetica,Arial,sans-serif;font-size:15px;color:${t.text};">{{what}}</td></tr></table>{{/each}}`,
        ),
        spacer(24),
        footer(t),
      ),
  },
  {
    id: 'sms-signup',
    name: 'Get our texts',
    category: 'grow-sms-list',
    templateType: 'themed',
    subject: 'Want the drops by text instead?',
    preheader: 'Two texts a month, early access, easy to stop.',
    overrides: { accent: '#5b3fa8', panel: '#f1edf9' },
    sampleData: { ...BASE, sms: { keyword: 'NORDLYS', shortcode: '2030', url: 'https://example.com/sms' } },
    text: `TEXT MESSAGES\n\nThe drops, by text\n\nTwo texts a month, never more. You hear about drops twelve hours early and restocks the minute they land.\n\nText {{sms.keyword}} to {{sms.shortcode}}, or sign up at {{sms.url}}\n\nMessage and data rates may apply. Reply STOP to cancel, HELP for help. Consent is not a condition of purchase.\n\n${FOOTER_TEXT}`,
    rows: (t) =>
      join(
        logoRow(t),
        row(join(eyebrow(t, 'Text messages'), heading(t, 'The drops, by text', { size: 30, align: 'center' }), paragraph(t, 'Hi {{contact.firstName}} — email is fine for the long reads, but restocks go in minutes. Texts are faster.', { align: 'center' })), {
          padding: '4px 32px 20px',
          align: 'center',
        }),
        panel(
          t,
          join(
            small(t, 'Text this keyword', { align: 'center' }),
            `<p style="margin:0 0 6px;font-family:${t.bodyFont};font-size:28px;font-weight:bold;letter-spacing:3px;color:${t.heading};text-align:center;">{{sms.keyword}}</p>`,
            small(t, 'to <strong>{{sms.shortcode}}</strong>', { align: 'center' }),
          ),
        ),
        row(button(t, 'Or sign up here', '{{sms.url}}', { align: 'center' }), { padding: '24px 32px 4px', align: 'center' }),
        divider(t),
        columns([
          join(small(t, '<strong>Two a month</strong>'), small(t, 'Drops and restocks. Never a third.')),
          join(small(t, '<strong>Twelve hours early</strong>'), small(t, 'Before the email goes out.')),
          join(small(t, '<strong>STOP works</strong>'), small(t, 'One word and it stops. No form.')),
        ], { gap: 22 }),
        spacer(20),
        row(small(t, 'Message and data rates may apply. Reply STOP to cancel or HELP for help. Consent is not a condition of any purchase.')),
        spacer(16),
        footer(t),
      ),
  },
  {
    id: 'book-a-service',
    name: 'Book a fitting',
    category: 'sell-services',
    templateType: 'themed',
    subject: 'Book a fitting with {{consultant.name}}',
    preheader: 'Thirty minutes, in the shop or over video.',
    sampleData: {
      ...BASE,
      consultant: { name: 'Kari Lie', role: 'Head of the repair desk', imageUrl: img('Kari', 120, 120) },
      services: [
        { name: 'Fitting and sizing', duration: '30 min', price: 'Free', url: 'https://example.com/book/fitting' },
        { name: 'Repair assessment', duration: '20 min', price: 'Free', url: 'https://example.com/book/repair' },
        { name: 'Wardrobe session', duration: '60 min', price: '750 kr', url: 'https://example.com/book/wardrobe' },
      ],
    },
    text: `BOOK A SESSION\n\nThirty minutes with someone who knows the stock\n\n{{#each services}}{{name}} — {{duration}}, {{price}}\nBook: {{url}}\n\n{{/each}}{{consultant.name}}, {{consultant.role}}, runs most of these. In the shop or over video, your choice.\n\n${FOOTER_TEXT}`,
    rows: (t) =>
      join(
        logoRow(t),
        row(join(eyebrow(t, 'Book a session'), heading(t, 'Thirty minutes with someone who knows the stock', { size: 27 }), paragraph(t, 'Hi {{contact.firstName}} — sizing across brands is a mess. Book a slot and we will sort it in one call, in the shop or over video.')), {
          padding: '4px 32px 20px',
        }),
        row(
          `{{#each services}}<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td valign="top" style="padding:14px 0;border-top:1px solid ${t.border};"><table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td class="stack" valign="middle">${subheading(t, '{{name}}', { size: 17 })}${small(t, '{{duration}} · {{price}}')}</td><td class="stack" align="right" valign="middle">${outlineButton(t, 'Book', '{{url}}', { align: 'right' })}</td></tr></table></td></tr></table>{{/each}}`,
        ),
        spacer(26),
        panel(t, mediaObject(image('{{consultant.imageUrl}}', '{{consultant.name}}', 120, 120, { radius: 60 }), join(subheading(t, '{{consultant.name}}', { size: 17 }), small(t, '{{consultant.role}}'), small(t, 'Fourteen years on the floor, and the person who taught the rest of us to darn.')), { imageWidth: 120 })),
        spacer(28),
        footer(t),
      ),
  },
  {
    id: 'thank-you-note',
    name: 'Thank you',
    category: 'thank-you',
    templateType: 'basic',
    subject: 'Thank you, {{contact.firstName}}',
    preheader: 'A short note, and something to pass on.',
    overrides: SERIF_THEME,
    sampleData: { ...BASE, referral: { code: 'OLA-NORDLYS', url: 'https://example.com/refer' }, signature: { name: 'Sigrid', role: 'Founder' } },
    text: `Thank you, {{contact.firstName}}\n\nTen years ago this was a table, a sewing machine and one stubborn idea about outerwear. It is a workshop now, and that is down to people like you buying one jacket and then telling someone about it.\n\nSo: thank you. Genuinely.\n\nIf you want to pass it on, your code is {{referral.code}} — it gives a friend 15% off and sends you the same.\n\nShare it: {{referral.url}}\n\n— {{signature.name}}, {{signature.role}}\n\n${FOOTER_TEXT}`,
    rows: (t) =>
      join(
        logoRow(t),
        row(join(heading(t, 'Thank you, {{contact.firstName}}', { size: 30, align: 'center' })), { padding: '4px 32px 16px', align: 'center' }),
        row(
          join(
            paragraph(t, 'Ten years ago this was a table, a sewing machine and one stubborn idea about outerwear. It is a workshop with eleven people now, and that is down to people buying one jacket and then telling someone about it.'),
            paragraph(t, 'So: thank you. Genuinely.'),
            `<p style="margin:24px 0 0;font-family:${t.headingFont};font-size:17px;color:${t.heading};">— {{signature.name}}, {{signature.role}}</p>`,
          ),
        ),
        divider(t, '28px 32px'),
        panel(
          t,
          join(
            small(t, '<strong>Pass it on</strong>', { align: 'center' }),
            small(t, 'Your code gives a friend 15% off their first order, and sends you the same.', { align: 'center' }),
            `<p style="margin:0 0 14px;font-family:${t.bodyFont};font-size:20px;font-weight:bold;letter-spacing:2px;color:${t.heading};text-align:center;">{{referral.code}}</p>`,
            button(t, 'Share your code', '{{referral.url}}', { align: 'center' }),
          ),
        ),
        spacer(28),
        footer(t),
      ),
  },
]
