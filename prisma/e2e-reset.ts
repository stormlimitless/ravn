import { PrismaClient } from '@prisma/client'
import { resetTables } from './reset'

const url = process.env.DATABASE_URL

// This truncates every table, so it refuses to run anywhere but the e2e database.
if (!url || !url.endsWith('ravn_e2e')) {
  console.error(`Refusing to run: DATABASE_URL must end in ravn_e2e, got ${url ?? '(unset)'}`)
  process.exit(1)
}

const prisma = new PrismaClient({ datasources: { db: { url } } })

resetTables(prisma)
  .then(() => console.log('e2e database emptied'))
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
