import { beforeEach, expect, test } from 'vitest'
import { resetDatabase } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { createTemplate, deleteTemplate, getTemplate, listTemplates, listTemplateVersions, updateTemplate } from '@/lib/email/templates'

beforeEach(resetDatabase)

const input = { slug: 'welcome', name: 'Welcome', subject: 'Hi {{name}}', html: '<p>Hi {{name}}</p>' }

test('create, read, update creates versions, list, delete', async () => {
  const { org } = await createTestOrg()
  const created = await createTemplate(org.id, input)
  expect(created.currentVersion.version).toBe(1)
  const updated = await updateTemplate(org.id, 'welcome', { ...input, subject: 'Hello {{name}}' })
  expect(updated?.currentVersion.version).toBe(2)
  expect((await getTemplate(org.id, 'welcome'))?.currentVersion.subject).toBe('Hello {{name}}')
  expect(await listTemplateVersions(org.id, 'welcome')).toHaveLength(2)
  expect(await listTemplates(org.id)).toMatchObject([{ slug: 'welcome', currentVersion: { version: 2 } }])
  expect(await deleteTemplate(org.id, 'welcome')).toBe(true)
  expect(await getTemplate(org.id, 'welcome')).toBeNull()
})

test('slug is unique per organization and validated', async () => {
  const { org } = await createTestOrg()
  const other = await createTestOrg({ slug: 'other', email: 'o@example.com' })
  await createTemplate(org.id, input)
  await expect(createTemplate(org.id, input)).rejects.toMatchObject({ code: 'slug_taken' })
  await expect(createTemplate(org.id, { ...input, slug: 'Bad Slug' })).rejects.toMatchObject({ code: 'invalid_slug' })
  await expect(createTemplate(other.org.id, input)).resolves.toBeTruthy()
  expect(await getTemplate(other.org.id, 'welcome')).not.toBeNull()
})
