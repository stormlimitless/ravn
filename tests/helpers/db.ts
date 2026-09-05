import { PrismaClient } from '@prisma/client'
import { resetTables } from '../../prisma/reset'

const url = process.env.TEST_DATABASE_URL
if (!url) throw new Error('TEST_DATABASE_URL is not set')

process.env.DATABASE_URL = url

export const testPrisma = new PrismaClient({ datasources: { db: { url } } })

export async function resetDatabase() {
  await resetTables(testPrisma)
}
