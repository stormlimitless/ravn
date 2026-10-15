'use client'

import { CheckCircle2, Info, TriangleAlert } from 'lucide-react'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { CampaignDesign } from '@/lib/campaigns/design'
import { designChecks } from './checks'

export function OptimizePanel({ design, text, onTextChange }: { design: CampaignDesign; text: string; onTextChange: (text: string) => void }) {
  const checks = designChecks(design, text)
  const warnings = checks.filter((c) => c.severity === 'warn')

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-medium">{warnings.length === 0 ? 'Nothing blocking this email' : `${warnings.length} thing${warnings.length === 1 ? '' : 's'} worth fixing`}</p>
        <p className="text-xs text-muted-foreground">Checks ravn can actually verify against this design.</p>
      </div>

      {checks.length === 0 ? (
        <div className="flex items-start gap-2 rounded-lg border p-3 text-sm">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
          <p>Alt text, links and a plain-text alternative are all in place.</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {checks.map((check) => (
            <li key={check.id} className="flex items-start gap-2 rounded-lg border p-3 text-sm">
              {check.severity === 'warn' ? <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" /> : <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
              <div>
                <p className="font-medium">{check.title}</p>
                <p className="text-xs text-muted-foreground">{check.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-1 border-t pt-4">
        <Label htmlFor="plainText" className="text-xs text-muted-foreground">Plain-text alternative</Label>
        <Textarea id="plainText" rows={10} className="font-mono text-xs" value={text} onChange={(e) => onTextChange(e.target.value)} placeholder="The text-only version of this email." />
        <p className="text-xs text-muted-foreground">Left empty, the email goes out as HTML only. An unsubscribe line is appended automatically when it is missing.</p>
      </div>
    </div>
  )
}
