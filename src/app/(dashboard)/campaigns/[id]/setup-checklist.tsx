import Link from 'next/link'
import { CheckCircle2, ChevronLeft, Circle, CircleDashed } from 'lucide-react'
import type { Campaign } from '@prisma/client'
import { StateBadge } from '@/components/state-badge'
import { LivePreview } from '@/components/live-preview'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { MERGE_TAGS, type CampaignSetup } from '@/lib/campaigns/audience-targeting'
import { previewContext } from '@/lib/campaigns/sample'
import type { SetupData } from '../editor-data'
import { CampaignLifecycleActions } from '../lifecycle-actions'
import type { ReviewItem } from '@/lib/campaigns/review'
import { isAbTest, TEST_HOURS, TEST_PERCENTS } from '@/lib/campaigns/ab-test'
import { ENGAGED_WINDOW_DAYS } from '@/lib/campaigns/engaged-first'
import { saveFromSectionAction, saveSubjectSectionAction, saveTestSectionAction, saveToSectionAction } from './actions'
import { ScheduleForm } from './schedule-form'
import { ReviewList, SendDialog } from './send-dialog'
import { SECTION_EDIT_LABELS, SECTION_LABELS, SECTION_PROMPTS, sectionComplete, sendBlocker, type CampaignSnapshot, type SectionId } from './sections'
import { TestEmailForm } from './test-email-form'

type Props = {
  campaign: Campaign
  setup: CampaignSetup
  recipients: number
  data: SetupData
  section: SectionId | null
  listName: string | null
  includeSegmentName: string | null
  excludeSegmentName: string | null
  review: ReviewItem[]
}

// A datetime-local input wants the local wall clock with no zone; the stored instant is rendered in
// the server's zone, which is the same zone the summary line below formats in.
function localInputValue(at: Date | null): string {
  if (!at) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(at.getHours())}:${pad(at.getMinutes())}`
}

function targetValue(campaign: Campaign): string {
  if (campaign.segmentId) return `segment:${campaign.segmentId}`
  if (campaign.tagFilter) return `tag:${campaign.tagFilter}`
  return 'all'
}

function excludeValue(setup: CampaignSetup): string {
  return setup.excludeKind === 'none' ? '' : `${setup.excludeKind}:${setup.excludeValue}`
}

function targetItems(data: SetupData): Record<string, string> {
  return {
    all: 'All subscribers in audience',
    ...Object.fromEntries(data.tags.map((t) => [`tag:${t.name}`, `Tagged ${t.name}`])),
    ...Object.fromEntries(data.segments.map((s) => [`segment:${s.id}`, s.name])),
  }
}

function SectionCard({
  id,
  complete,
  optional,
  summary,
  expanded,
  campaignId,
  editHref,
  children,
}: {
  id: SectionId
  complete: boolean
  /** An optional step that has not been set up: neither done nor blocking. */
  optional?: boolean
  summary: React.ReactNode
  expanded: boolean
  campaignId: string
  /** Set when the step is edited on a page of its own rather than by expanding in place. */
  editHref?: string
  children?: React.ReactNode
}) {
  return (
    <Card>
      <CardContent className="flex items-start gap-3">
        {optional ? (
          <CircleDashed className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        ) : complete ? (
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" />
        ) : (
          <Circle className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        )}
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            {SECTION_LABELS[id]}
            {optional && <span className="ml-2 text-xs font-normal text-muted-foreground">Optional</span>}
          </p>
          <div className="mt-0.5 text-sm text-muted-foreground">{summary}</div>
        </div>
        <Link href={editHref ?? (expanded ? `/campaigns/${campaignId}` : `/campaigns/${campaignId}?section=${id}`)} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          {!editHref && expanded ? 'Close' : SECTION_EDIT_LABELS[id]}
        </Link>
      </CardContent>
      {!editHref && expanded && (
        <CardContent className="border-t pt-4">
          <p className="mb-4 text-sm text-muted-foreground">{SECTION_PROMPTS[id]}</p>
          {children}
        </CardContent>
      )}
    </Card>
  )
}

function SaveRow({ campaignId }: { campaignId: string }) {
  return (
    <div className="flex gap-2 pt-1">
      <Button type="submit">Save</Button>
      <Link href={`/campaigns/${campaignId}`} className={buttonVariants({ variant: 'outline' })}>Cancel</Link>
    </div>
  )
}

export function SetupChecklist({ campaign, setup, recipients, data, section, listName, includeSegmentName, excludeSegmentName, review }: Props) {
  const snapshot: CampaignSnapshot = {
    state: campaign.state,
    listId: campaign.listId,
    recipients,
    from: campaign.from,
    subject: campaign.subject,
    scheduledAt: campaign.scheduledAt,
    html: campaign.html,
    templateId: campaign.templateId,
  }
  const blocker = sendBlocker(snapshot)
  const ready = blocker === null
  const complete = (id: SectionId) => sectionComplete(id, snapshot)
  const targeting = includeSegmentName ?? (campaign.tagFilter ? `Contacts tagged ${campaign.tagFilter}` : 'All subscribers')
  const exclusion = setup.excludeKind === 'tag' ? `tag ${setup.excludeValue}` : setup.excludeKind === 'segment' ? `segment ${excludeSegmentName ?? 'selected'}` : null
  // Only email identities can be offered as a list; with just a verified domain the address is typed.
  const hasEmailIdentity = data.senderAddresses.length > 0
  const senderOptions = !campaign.from || data.senderAddresses.includes(campaign.from) ? data.senderAddresses : [campaign.from, ...data.senderAddresses]

  const checklist = (
    <div className="space-y-3">
      <SectionCard
        id="to"
        complete={complete('to')}
        expanded={section === 'to'}
        campaignId={campaign.id}
        summary={
          <>
            <p>
              {targeting} in the audience {listName ?? 'none chosen'}. {recipients} recipient{recipients === 1 ? '' : 's'}
              {exclusion && <> · excluding {exclusion}</>}
            </p>
            {setup.personalizeTo && <p>The &quot;To&quot; field is personalized with {setup.toMergeTag}</p>}
            {campaign.engagedFirst && <p>Engaged contacts first · the rest when you choose</p>}
          </>
        }
      >
        <form action={saveToSectionAction} className="space-y-4">
          <input type="hidden" name="id" value={campaign.id} />
          <div className="space-y-1">
            <Label htmlFor="listId">Audience</Label>
            <Select name="listId" defaultValue={campaign.listId} items={Object.fromEntries(data.lists.map((l) => [l.id, l.name]))} required>
              <SelectTrigger id="listId" className="w-full max-w-md"><SelectValue placeholder="Choose an audience" /></SelectTrigger>
              <SelectContent>{data.lists.map((l) => <SelectItem key={l.id} value={l.id}>{l.name} ({l.subscribed} subscribed)</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="sendTo">Send to</Label>
            <Select name="sendTo" defaultValue={targetValue(campaign)} items={targetItems(data)}>
              <SelectTrigger id="sendTo" className="w-full max-w-md"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectGroup><SelectItem value="all">All subscribers in audience</SelectItem></SelectGroup>
                <SelectGroup><SelectLabel>Target contacts</SelectLabel></SelectGroup>
                {data.tags.length > 0 && (
                  <SelectGroup>
                    <SelectLabel>TAGS</SelectLabel>
                    {data.tags.map((t) => <SelectItem key={t.name} value={`tag:${t.name}`}>{t.name} ({t.count})</SelectItem>)}
                  </SelectGroup>
                )}
                {data.segments.length > 0 && (
                  <SelectGroup>
                    <SelectLabel>PRE-BUILT SEGMENTS</SelectLabel>
                    {data.segments.map((s) => <SelectItem key={s.id} value={`segment:${s.id}`}>{s.name}</SelectItem>)}
                  </SelectGroup>
                )}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="exclude">Do not send to (optional)</Label>
            <Select name="exclude" defaultValue={excludeValue(setup)} items={{ '': 'Nobody is excluded', ...targetItems(data) }}>
              <SelectTrigger id="exclude" className="w-full max-w-md"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectGroup><SelectItem value="">Nobody is excluded</SelectItem></SelectGroup>
                {data.tags.length > 0 && (
                  <SelectGroup>
                    <SelectLabel>TAGS</SelectLabel>
                    {data.tags.map((t) => <SelectItem key={t.name} value={`tag:${t.name}`}>{t.name} ({t.count})</SelectItem>)}
                  </SelectGroup>
                )}
                {data.segments.length > 0 && (
                  <SelectGroup>
                    <SelectLabel>PRE-BUILT SEGMENTS</SelectLabel>
                    {data.segments.map((s) => <SelectItem key={s.id} value={`segment:${s.id}`}>{s.name}</SelectItem>)}
                  </SelectGroup>
                )}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Anyone matching this is removed from the send, even when the target above includes them.</p>
          </div>
          <div className="flex items-start gap-2 rounded-lg border p-3">
            <Checkbox id="engagedFirst" name="engagedFirst" defaultChecked={campaign.engagedFirst} className="mt-0.5" />
            <div>
              <Label htmlFor="engagedFirst">Send to engaged contacts first</Label>
              <p className="text-xs text-muted-foreground">Only contacts who opened or clicked something in the last {ENGAGED_WINDOW_DAYS} days get it at first. Strong early engagement tells inbox providers the mail is wanted; send to the rest from the report once the numbers look good.</p>
            </div>
          </div>
          <div className="space-y-2 rounded-lg border p-3">
            <div className="flex items-start gap-2">
              <Checkbox id="personalizeTo" name="personalizeTo" defaultChecked={setup.personalizeTo} className="mt-0.5" />
              <div>
                <Label htmlFor="personalizeTo">Personalize the &quot;To&quot; field</Label>
                <p className="text-xs text-muted-foreground">Shows the recipient&apos;s name rather than their email address in the &quot;To&quot; line, which can lift open rates.</p>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="toMergeTag">Merge tag</Label>
              <Select name="toMergeTag" defaultValue={setup.toMergeTag}>
                <SelectTrigger id="toMergeTag" className="w-56"><SelectValue /></SelectTrigger>
                <SelectContent>{MERGE_TAGS.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <SaveRow campaignId={campaign.id} />
        </form>
      </SectionCard>

      <SectionCard
        id="from"
        complete={complete('from')}
        expanded={section === 'from'}
        campaignId={campaign.id}
        summary={campaign.from ? `${campaign.fromName ? `${campaign.fromName} • ` : ''}${campaign.from}` : 'No sender chosen yet'}
      >
        <form action={saveFromSectionAction} className="space-y-4">
          <input type="hidden" name="id" value={campaign.id} />
          <div className="space-y-1">
            <Label htmlFor="fromName">Name</Label>
            <Input id="fromName" name="fromName" defaultValue={campaign.fromName ?? ''} placeholder="Sam Lee" className="max-w-md" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="from">Email address</Label>
            {hasEmailIdentity ? (
              <Select name="from" defaultValue={campaign.from || senderOptions[0]} items={Object.fromEntries(senderOptions.map((a) => [a, a]))} required>
                <SelectTrigger id="from" className="w-full max-w-md"><SelectValue placeholder="Choose a verified address" /></SelectTrigger>
                <SelectContent>{senderOptions.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}</SelectContent>
              </Select>
            ) : (
              <Input id="from" name="from" type="email" defaultValue={campaign.from} className="max-w-md" required />
            )}
            <p className="text-xs text-muted-foreground">
              {data.senderAddresses.length + data.senderDomains.length === 0
                ? 'No verified sending identity yet — verify a domain or address in Settings before sending.'
                : `Verified: ${[...data.senderAddresses, ...data.senderDomains.map((d) => `@${d}`)].join(', ')}`}
            </p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="replyTo">Reply-to (optional)</Label>
            <Input id="replyTo" name="replyTo" type="email" defaultValue={campaign.replyTo ?? ''} className="max-w-md" />
          </div>
          <SaveRow campaignId={campaign.id} />
        </form>
      </SectionCard>

      <SectionCard
        id="subject"
        complete={complete('subject')}
        expanded={section === 'subject'}
        campaignId={campaign.id}
        summary={
          campaign.subject ? (
            <>
              <p>{campaign.subject}</p>
              <p>{setup.previewText || 'No preview text'}</p>
            </>
          ) : (
            'No subject line yet'
          )
        }
      >
        <form action={saveSubjectSectionAction} className="space-y-4">
          <input type="hidden" name="id" value={campaign.id} />
          <div className="space-y-1">
            <Label htmlFor="subject">Subject</Label>
            <Input id="subject" name="subject" defaultValue={campaign.subject} placeholder="Hi {{contact.firstName}}, here is what's new" required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="previewText">Preview text</Label>
            <Input id="previewText" name="previewText" defaultValue={setup.previewText} placeholder="A line inboxes show next to the subject" maxLength={300} />
          </div>
          <SaveRow campaignId={campaign.id} />
        </form>
      </SectionCard>

      <SectionCard
        id="test"
        complete={complete('test')}
        optional={!isAbTest(campaign)}
        expanded={section === 'test'}
        campaignId={campaign.id}
        summary={
          isAbTest(campaign)
            ? `${campaign.testSubjects.length + 1} subject lines to ${campaign.testPercent}% of the audience · best ${campaign.testMetric === 'opens' ? 'open' : 'click'} rate after ${campaign.testHours} hour${campaign.testHours === 1 ? '' : 's'} wins`
            : 'No test · everyone gets the same subject line'
        }
      >
        <form action={saveTestSectionAction} className="space-y-4">
          <input type="hidden" name="id" value={campaign.id} />
          <div className="flex items-center gap-2">
            <Checkbox id="enabled" name="enabled" defaultChecked={isAbTest(campaign)} />
            <Label htmlFor="enabled">Test subject lines</Label>
          </div>
          <div className="space-y-1">
            <Label>Subject A</Label>
            <p className="text-sm text-muted-foreground">{campaign.subject || 'Set the subject line above first.'}</p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="subjectB">Subject B</Label>
            <Input id="subjectB" name="subjectB" defaultValue={campaign.testSubjects[0] ?? ''} placeholder="Another way to say it" maxLength={998} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="subjectC">Subject C (optional)</Label>
            <Input id="subjectC" name="subjectC" defaultValue={campaign.testSubjects[1] ?? ''} maxLength={998} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="testPercent">Test on</Label>
              <Select name="testPercent" defaultValue={String(campaign.testPercent ?? 20)} items={Object.fromEntries(TEST_PERCENTS.map((p) => [String(p), `${p}% of the audience`]))}>
                <SelectTrigger id="testPercent" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{TEST_PERCENTS.map((p) => <SelectItem key={p} value={String(p)}>{p}% of the audience</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="testMetric">Winner</Label>
              <Select name="testMetric" defaultValue={campaign.testMetric} items={{ opens: 'Best open rate', clicks: 'Best click rate' }}>
                <SelectTrigger id="testMetric" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="opens">Best open rate</SelectItem>
                  <SelectItem value="clicks">Best click rate</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="testHours">Decide after</Label>
              <Select name="testHours" defaultValue={String(campaign.testHours)} items={Object.fromEntries(TEST_HOURS.map((h) => [String(h), `${h} hour${h === 1 ? '' : 's'}`]))}>
                <SelectTrigger id="testHours" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{TEST_HOURS.map((h) => <SelectItem key={h} value={String(h)}>{h} hour{h === 1 ? '' : 's'}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">The test group is split evenly between the subject lines. Opens and clicks from link scanners do not count towards the result.</p>
          <SaveRow campaignId={campaign.id} />
        </form>
      </SectionCard>

      <SectionCard
        id="schedule"
        complete={complete('schedule')}
        optional={!campaign.scheduledAt}
        expanded={section === 'schedule'}
        campaignId={campaign.id}
        summary={campaign.scheduledAt ? campaign.scheduledAt.toLocaleString() : 'Send immediately'}
      >
        <ScheduleForm campaignId={campaign.id} scheduledAt={localInputValue(campaign.scheduledAt)} />
      </SectionCard>

      <SectionCard
        id="content"
        complete={complete('content')}
        expanded={section === 'content'}
        campaignId={campaign.id}
        editHref={`/campaigns/${campaign.id}/design`}
        summary={
          campaign.templateId
            ? 'Drawn from a template · editing the design copies it onto this campaign'
            : complete('content')
              ? `Designed · ${campaign.text ? 'a plain-text alternative will be included' : 'no plain-text alternative'}`
              : 'Nothing designed yet'
        }
      />
    </div>
  )

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/campaigns" aria-label="Back to campaigns" className={buttonVariants({ variant: 'ghost', size: 'icon' })}><ChevronLeft /></Link>
          <h1 className="text-2xl font-semibold tracking-tight">{campaign.name}</h1>
          <StateBadge value={campaign.state} />
          {campaign.archivedAt && <StateBadge value="archived" />}
        </div>
        <div className="flex items-center gap-2">
          <Link href="/campaigns" className={buttonVariants({ variant: 'ghost' })}>Finish later</Link>
          <SendDialog campaignId={campaign.id} recipients={recipients} scheduledAt={campaign.scheduledAt ? campaign.scheduledAt.toLocaleString() : null} blocker={blocker} review={review} />
        </div>
      </div>

      <h2 className="mb-4 text-lg font-medium">{ready ? 'Your email is ready to send!' : 'Finish these steps to send your email'}</h2>

      {ready ? (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
          {checklist}
          <div className="space-y-4">
            {review.length > 0 && (
              <Card>
                <CardContent>
                  <p className="mb-3 font-medium">Pre-send checks</p>
                  <ReviewList items={review} />
                </CardContent>
              </Card>
            )}
            <LivePreview subject={campaign.subject} html={campaign.html ?? ''} text={campaign.text} data={previewContext(campaign)} height={420} />
            <TestEmailForm campaignId={campaign.id} />
          </div>
        </div>
      ) : (
        checklist
      )}

      <div className="mt-8">
        <CampaignLifecycleActions campaign={campaign} />
      </div>
    </>
  )
}
