import { z } from 'zod'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { CallToolRequestSchema, ErrorCode, ListToolsRequestSchema, McpError, type CallToolResult, type Tool } from '@modelcontextprotocol/sdk/types.js'
import { authenticateApiKey } from '@/lib/auth/api-keys'
import { apiError } from '@/lib/api/respond'
import { JSON_SCHEMA_OPTIONS, OPERATIONS, pathParams, stripMeta, type Operation } from '@/lib/api/openapi'
import { ROUTES } from './routes'

const SEND_WARNING = 'Sending is irreversible: the email is delivered and cannot be recalled. Confirm the recipients and content with the user before calling this tool.'
const DELETE_WARNING = 'This cannot be undone. Confirm with the user before calling this tool.'

function toTool(op: Operation): Tool {
  const path = Object.fromEntries(pathParams(op.path).map((name) => [name, z.string().min(1)]))
  const input = z.object({ ...path, ...(op.body ?? op.query)?.shape })
  const warning = op.scope === 'send' ? SEND_WARNING : op.method === 'DELETE' ? DELETE_WARNING : undefined
  return {
    name: op.id,
    title: op.summary,
    description: [`${op.summary}.`, op.description, warning].filter(Boolean).join(' '),
    inputSchema: stripMeta(z.toJSONSchema(input, JSON_SCHEMA_OPTIONS)) as Tool['inputSchema'],
    annotations: { readOnlyHint: op.scope === 'read', destructiveHint: op.method === 'DELETE', openWorldHint: op.scope === 'send' },
  }
}

const TOOLS = OPERATIONS.map(toTool)

function toolError(code: string, message: string): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: JSON.stringify({ error: { code, message } }) }] }
}

// A tool call is a v1 request made in-process: path parameters fill the path, the remaining
// arguments become the query string of a GET or DELETE and the JSON body of anything else.
async function callTool(op: Operation, args: Record<string, unknown>, authorization: string, origin: string): Promise<CallToolResult> {
  const names = pathParams(op.path)
  const params: Record<string, string> = {}
  for (const name of names) {
    const value = args[name]
    if (typeof value !== 'string' || value === '') return toolError('validation_error', `Argument ${name} is required.`)
    params[name] = value
  }
  const rest = Object.fromEntries(Object.entries(args).filter(([name, value]) => !names.includes(name) && value !== undefined && value !== null))
  const url = new URL(`/api/v1${op.path.replace(/\{(\w+)\}/g, (_, name: string) => encodeURIComponent(params[name]))}`, origin)
  const hasBody = op.method === 'POST' || op.method === 'PUT'
  if (!hasBody) for (const [name, value] of Object.entries(rest)) url.searchParams.set(name, String(value))
  const req = new Request(url, {
    method: op.method,
    headers: { authorization, 'content-type': 'application/json' },
    ...(hasBody ? { body: JSON.stringify(rest) } : {}),
  })
  const res = await ROUTES[op.path][op.method]!(req, { params: Promise.resolve(params) })
  const text = res.status === 204 ? op.success.description : await res.text()
  return { ...(res.ok ? {} : { isError: true }), content: [{ type: 'text', text }] }
}

function createServer(authorization: string, origin: string) {
  const server = new Server(
    { name: 'ravn', version: '1' },
    { capabilities: { tools: {} }, instructions: 'Each tool is one Ravn REST API endpoint and needs the same API key scope. Errors carry the REST error code and message.' },
  )
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: TOOLS }))
  server.setRequestHandler(CallToolRequestSchema, (request) => {
    const op = OPERATIONS.find((o) => o.id === request.params.name)
    if (!op) throw new McpError(ErrorCode.InvalidParams, `Unknown tool ${request.params.name}.`)
    return callTool(op, request.params.arguments ?? {}, authorization, origin)
  })
  return server
}

export async function POST(req: Request): Promise<Response> {
  const authorization = req.headers.get('authorization')
  if (!(await authenticateApiKey(authorization))) return apiError(401, 'unauthorized', 'Invalid or missing API key.')
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  await createServer(authorization!, new URL(req.url).origin).connect(transport)
  return transport.handleRequest(req)
}
