import { readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { expect, test } from 'vitest'
import { OPERATIONS, openApiDocument } from '@/lib/api/openapi'
import { ROUTES } from '@/app/api/mcp/routes'
import { GET } from '@/app/api/v1/openapi.json/route'

const V1 = join(__dirname, '../../src/app/api/v1')
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? routeFiles(join(dir, entry.name)) : entry.name === 'route.ts' ? [join(dir, entry.name)] : [],
  )
}

function apiPath(file: string): string {
  const segments = relative(V1, file).split(sep).slice(0, -1)
  return '/' + segments.map((s) => s.replace(/^\[(\w+)\]$/, '{$1}')).join('/')
}

async function routeOperations() {
  const found: string[] = []
  for (const file of routeFiles(V1)) {
    const path = apiPath(file)
    if (path === '/openapi.json') continue
    const mod = (await import(file)) as Record<string, unknown>
    for (const method of METHODS) if (typeof mod[method] === 'function') found.push(`${method} ${path}`)
  }
  return found.sort()
}

test('the document and the route files describe the same endpoints', async () => {
  const doc = openApiDocument()
  const documented = Object.entries(doc.paths)
    .flatMap(([path, methods]) => Object.keys(methods).map((method) => `${method.toUpperCase()} ${path}`))
    .sort()
  expect(documented).toEqual(await routeOperations())
})

test('every operation dispatches to its route handler and has a unique id', () => {
  for (const op of OPERATIONS) expect(ROUTES[op.path]?.[op.method], `${op.method} ${op.path}`).toBeTypeOf('function')
  expect(new Set(OPERATIONS.map((op) => op.id)).size).toBe(OPERATIONS.length)
})

test('every reference resolves to a component', () => {
  const doc = openApiDocument()
  const refs = [...JSON.stringify(doc).matchAll(/"\$ref":"([^"]+)"/g)].map((m) => m[1])
  expect(refs.length).toBeGreaterThan(0)
  for (const ref of new Set(refs)) {
    const [, kind, name] = ref.match(/^#\/components\/(schemas|responses)\/(\w+)$/) ?? []
    expect(kind && name in doc.components[kind as 'schemas' | 'responses'], ref).toBeTruthy()
  }
})

test('the document is served without authentication', async () => {
  const res = GET()
  expect(res.status).toBe(200)
  const body = await res.json()
  expect(body.openapi).toBe('3.1.0')
  expect(body.paths['/emails'].post.operationId).toBe('send_email')
  expect(body.paths['/contacts'].get.parameters.map((p: { name: string }) => p.name)).toEqual(['limit', 'cursor', 'email', 'tag', 'list', 'status'])
})
