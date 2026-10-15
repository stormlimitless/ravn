import { PrismaClient } from '@prisma/client'
import { hashPassword } from '../src/lib/auth/password'

const prisma = new PrismaClient()
const STATES = ['delivered', 'delivered', 'delivered', 'sent', 'bounced', 'complained', 'failed'] as const

async function main() {
  const passwordHash = await hashPassword('password1234')
  const user = await prisma.user.upsert({ where: { email: 'dev@ravn.local' }, update: {}, create: { email: 'dev@ravn.local', name: 'Dev', passwordHash } })
  const org = await prisma.organization.upsert({ where: { slug: 'dev' }, update: {}, create: { name: 'Dev', slug: 'dev', defaultFrom: 'hello@ravn.local', defaultFromName: 'ravn dev' } })
  await prisma.membership.upsert({ where: { userId_organizationId: { userId: user.id, organizationId: org.id } }, update: {}, create: { userId: user.id, organizationId: org.id, role: 'owner' } })
  await prisma.sendingIdentity.upsert({ where: { organizationId_value: { organizationId: org.id, value: 'ravn.local' } }, update: {}, create: { organizationId: org.id, type: 'domain', value: 'ravn.local', status: 'verified', dkimTokens: ['a1', 'b2', 'c3'], dkimStatus: 'SUCCESS', isDefault: true } })

  // The brand kit page materialises an empty kit on first view, so fill the palette in when it is
  // still empty rather than only on create — but never overwrite colors someone has curated.
  const brandColors = ['#181548', '#241f6d', '#2c2685']
  const brandKit = await prisma.brandKit.findUnique({ where: { organizationId: org.id } })
  if (brandKit === null || brandKit.colors.length === 0) {
    await prisma.brandKit.upsert({ where: { organizationId: org.id }, update: { colors: brandColors }, create: { organizationId: org.id, colors: brandColors } })
  }

  const existing = await prisma.template.findUnique({ where: { organizationId_slug: { organizationId: org.id, slug: 'welcome' } } })
  let versionId = existing?.currentVersionId ?? null
  if (!existing) {
    const template = await prisma.template.create({ data: { organizationId: org.id, slug: 'welcome', name: 'Welcome' } })
    const version = await prisma.templateVersion.create({ data: { templateId: template.id, version: 1, subject: 'Welcome, {{name}}', html: '<h1>Hello {{name}}</h1><p>Thanks for joining.</p>', sampleData: { name: 'Ola' } } })
    await prisma.template.update({ where: { id: template.id }, data: { currentVersionId: version.id } })
    versionId = version.id
  }

  if ((await prisma.message.count({ where: { organizationId: org.id } })) === 0) {
    for (let i = 0; i < 30; i++) {
      const state = STATES[i % STATES.length]
      const createdAt = new Date(Date.now() - Math.floor(i / 2) * 86_400_000 - i * 3_600_000)
      const to = `user${i}@example.com`
      const message = await prisma.message.create({
        data: {
          organizationId: org.id, templateVersionId: versionId, to: [to], from: 'hello@ravn.local', fromName: 'ravn dev', subject: `Welcome, User ${i}`,
          html: `<h1>Hello User ${i}</h1>`, text: `Hello User ${i}`, tags: [i % 3 === 0 ? 'onboarding' : 'newsletter'], state, createdAt, queuedAt: createdAt,
          sentAt: state === 'failed' ? null : createdAt, deliveredAt: state === 'delivered' ? new Date(createdAt.getTime() + 2000) : null,
          failedAt: state === 'failed' ? createdAt : null, error: state === 'failed' ? 'MessageRejected: Email address is not verified.' : null,
          sesMessageId: state === 'failed' ? null : `seed-${i}`,
        },
      })
      if (state === 'delivered') await prisma.messageEvent.create({ data: { messageId: message.id, type: 'delivery', payload: { seed: true }, occurredAt: new Date(createdAt.getTime() + 2000) } })
      if (state === 'bounced') {
        await prisma.messageEvent.create({ data: { messageId: message.id, type: 'bounce', payload: { bounce: { bounceType: 'Permanent' } }, occurredAt: new Date(createdAt.getTime() + 2000) } })
        await prisma.suppression.upsert({ where: { organizationId_email: { organizationId: org.id, email: to } }, update: {}, create: { organizationId: org.id, email: to, reason: 'hardBounce', sourceMessageId: message.id } })
      }
      if (state === 'complained') {
        await prisma.messageEvent.create({ data: { messageId: message.id, type: 'complaint', payload: { seed: true }, occurredAt: new Date(createdAt.getTime() + 60_000) } })
        await prisma.suppression.upsert({ where: { organizationId_email: { organizationId: org.id, email: to } }, update: {}, create: { organizationId: org.id, email: to, reason: 'complaint', sourceMessageId: message.id } })
      }
    }
  }
  const list = await prisma.list.upsert({
    where: { organizationId_slug: { organizationId: org.id, slug: 'newsletter' } },
    update: {},
    create: { organizationId: org.id, name: 'Newsletter', slug: 'newsletter', description: 'Monthly product news' },
  })
  if ((await prisma.contact.count({ where: { organizationId: org.id } })) === 0) {
    const names = ['Ola', 'Kari', 'Per', 'Anne', 'Lars']
    for (let i = 0; i < names.length; i++) {
      const contact = await prisma.contact.create({ data: { organizationId: org.id, email: `contact${i}@example.com`, firstName: names[i], tags: i < 2 ? ['vip'] : [], attributes: { plan: i % 2 ? 'pro' : 'free' }, source: 'manual' } })
      await prisma.listMembership.create({ data: { organizationId: org.id, contactId: contact.id, listId: list.id } })
    }
  }
  console.log('Seeded dev@ravn.local / password1234')
}

main().finally(() => prisma.$disconnect())
