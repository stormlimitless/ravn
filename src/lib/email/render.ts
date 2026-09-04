import Handlebars from 'handlebars'
import { convert } from 'html-to-text'
import { format } from 'date-fns'

export type TemplateSource = { subject: string; html: string; text?: string | null }
export type RenderResult = { subject: string; html: string; text: string; warnings: string[] }
type Field = 'subject' | 'html' | 'text'

export class TemplateRenderError extends Error {
  constructor(public details: { field: Field; message: string }) {
    super(`Template ${details.field}: ${details.message}`)
  }
}

const hbs = Handlebars.create()
hbs.registerHelper('formatDate', (value: unknown, pattern: unknown) => {
  const date = value instanceof Date ? value : new Date(String(value))
  if (Number.isNaN(date.getTime())) return ''
  return format(date, typeof pattern === 'string' ? pattern : 'yyyy-MM-dd')
})

const BUILTIN = new Set(['if', 'unless', 'each', 'with', 'lookup', 'log', 'this', 'else', 'formatDate'])
const RUNTIME = { allowProtoPropertiesByDefault: false, allowProtoMethodsByDefault: false }

export function htmlToPlainText(html: string): string {
  return convert(html, { wordwrap: 80, selectors: [{ selector: 'img', format: 'skip' }] }).trim()
}

function collectUnresolved(source: string, data: Record<string, unknown>, field: Field, warnings: string[]) {
  let ast: hbs.AST.Program
  try {
    ast = hbs.parse(source)
  } catch {
    return
  }
  const seen = new Set<string>()
  const visit = (node: hbs.AST.Node, depth: number) => {
    if (node.type !== 'MustacheStatement' && node.type !== 'BlockStatement') return
    const n = node as hbs.AST.MustacheStatement | hbs.AST.BlockStatement
    if (n.path.type !== 'PathExpression') return
    const path = n.path as hbs.AST.PathExpression
    const root = path.parts[0]
    const candidates = n.params.filter((p): p is hbs.AST.PathExpression => p.type === 'PathExpression').map((p) => p.parts[0])
    if (!BUILTIN.has(path.original) && !path.data) candidates.unshift(root)
    if (depth === 0) {
      for (const c of candidates) {
        if (c && !(c in data) && !seen.has(c)) {
          seen.add(c)
          warnings.push(`Unresolved variable "${c}" in ${field}`)
        }
      }
    }
    if (node.type === 'BlockStatement') {
      const block = node as hbs.AST.BlockStatement
      const nested = path.original === 'each' || path.original === 'with' ? depth + 1 : depth
      block.program?.body.forEach((b) => visit(b, nested))
      block.inverse?.body.forEach((b) => visit(b, nested))
    }
  }
  ast.body.forEach((b) => visit(b, 0))
}

function compile(source: string, field: Field) {
  try {
    return hbs.compile(source, { strict: false, noEscape: field !== 'html' })
  } catch (e) {
    throw new TemplateRenderError({ field, message: e instanceof Error ? e.message : String(e) })
  }
}

function run(template: HandlebarsTemplateDelegate, data: Record<string, unknown>, field: Field) {
  try {
    return template(data, RUNTIME)
  } catch (e) {
    throw new TemplateRenderError({ field, message: e instanceof Error ? e.message : String(e) })
  }
}

export function renderTemplate(source: TemplateSource, data: Record<string, unknown>): RenderResult {
  const warnings: string[] = []
  const subjectTpl = compile(source.subject, 'subject')
  const htmlTpl = compile(source.html, 'html')
  const textTpl = source.text ? compile(source.text, 'text') : null
  collectUnresolved(source.subject, data, 'subject', warnings)
  collectUnresolved(source.html, data, 'html', warnings)
  if (source.text) collectUnresolved(source.text, data, 'text', warnings)
  const subject = run(subjectTpl, data, 'subject').replace(/\s+/g, ' ').trim()
  const html = run(htmlTpl, data, 'html')
  const text = textTpl ? run(textTpl, data, 'text') : htmlToPlainText(html)
  return { subject, html, text, warnings }
}
