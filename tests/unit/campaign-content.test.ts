import { expect, test } from 'vitest'
import { campaignContext, ensureUnsubscribeLink, listUnsubscribeHeaders } from '@/lib/campaigns/content'
import { containsAddress, ensurePostalAddress } from '@/lib/campaigns/footer'
import { contactVars, previewContext, SAMPLE_CONTACT } from '@/lib/campaigns/sample'
import { verifyUnsubscribeToken } from '@/lib/campaigns/unsubscribe'

const campaign = { id: 'camp1', name: 'Launch', subject: 'Hi {{contact.firstName}}', listId: 'list1' }

test('contactVars flattens attributes under core fields', () => {
  expect(contactVars({ ...SAMPLE_CONTACT, attributes: { plan: 'pro', email: 'spoof' } })).toEqual({ plan: 'pro', email: 'sample@example.com', firstName: 'Sample', lastName: 'Contact' })
  expect(previewContext(campaign)).toMatchObject({ unsubscribeUrl: '#', campaign: { name: 'Launch' }, contact: { email: 'sample@example.com' } })
})

test('campaignContext signs a token for the contact and list', () => {
  const { data, token } = campaignContext({ ...SAMPLE_CONTACT, id: 'contact1' }, campaign)
  expect(verifyUnsubscribeToken(token)).toEqual({ contactId: 'contact1', listId: 'list1', campaignId: 'camp1' })
  expect(data.unsubscribeUrl).toBe(`http://localhost:3000/u/${token}`)
  expect(data.campaign).toEqual({ name: 'Launch', subject: 'Hi {{contact.firstName}}' })
})

test('ensureUnsubscribeLink appends a footer only when the template lacks the variable', () => {
  const withLink = ensureUnsubscribeLink({ subject: 's', html: '<p><a href="{{unsubscribeUrl}}">bye</a></p>', text: 'bye {{unsubscribeUrl}}' })
  expect(withLink.html).toBe('<p><a href="{{unsubscribeUrl}}">bye</a></p>')
  expect(withLink.text).toBe('bye {{unsubscribeUrl}}')
  const body = ensureUnsubscribeLink({ subject: 's', html: '<html><body><p>hi</p></body></html>', text: 'hi' })
  expect(body.html).toBe('<html><body><p>hi</p><p style="font-size:12px;color:#666">You receive this email because you subscribed. <a href="{{unsubscribeUrl}}">Unsubscribe</a>.</p></body></html>')
  expect(body.text).toBe('hi\n\nUnsubscribe: {{unsubscribeUrl}}')
  const bare = ensureUnsubscribeLink({ subject: 's', html: '<p>hi</p>', text: null })
  expect(bare.html.endsWith('Unsubscribe</a>.</p>')).toBe(true)
  expect(bare.text).toBeNull()
})

test('listUnsubscribeHeaders uses the https URL and a mailto on the sending domain', () => {
  expect(listUnsubscribeHeaders('tok', 'news@mail.acme.io')).toEqual({
    'List-Unsubscribe': '<http://localhost:3000/u/tok>, <mailto:unsubscribe@mail.acme.io?subject=tok>',
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  })
})

test('ensurePostalAddress adds the address once, before the body closes', () => {
  const source = { subject: 's', html: '<html><body><p>hi</p></body></html>', text: 'hi' }
  const withAddress = ensurePostalAddress(source, 'Acme & Co\nStorgata 1, 0155 Oslo')
  expect(withAddress.html).toBe('<html><body><p>hi</p><p style="font-size:12px;color:#666">Acme &amp; Co<br>Storgata 1<br>0155 Oslo</p></body></html>')
  expect(withAddress.text).toBe('hi\n\nAcme & Co, Storgata 1, 0155 Oslo')
  expect(ensurePostalAddress(source, null)).toBe(source)
  expect(ensurePostalAddress(source, '  ')).toBe(source)
})

test('ensurePostalAddress leaves an email alone when its own footer already has the address', () => {
  const html = '<p>hi</p><footer><p>Acme   AS</p><p>Storgata 1, 0155 OSLO</p></footer>'
  expect(containsAddress(html, 'Acme AS\nStorgata 1\n0155 Oslo')).toBe(true)
  expect(ensurePostalAddress({ subject: 's', html, text: null }, 'Acme AS, Storgata 1, 0155 Oslo').html).toBe(html)
  expect(containsAddress('<p>Acme AS</p>', 'Acme AS, Storgata 1')).toBe(false)
})
