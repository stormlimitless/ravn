import { openApiDocument } from '@/lib/api/openapi'

const document = openApiDocument()

export const GET = () => Response.json(document)
