import type { Step } from '@/lib/automations/schemas'
import type { EditorTriggerType } from './automation-editor'

// Common journeys as a starting point. A recipe only pre-fills the editor; nothing is saved until
// the user saves, so every subject, wait and email body is theirs to change first.

export type Recipe = {
  id: string
  name: string
  description: string
  triggerType: EditorTriggerType
  triggerEvent?: string
  steps: (from: string) => Step[]
}

const DAY = 86_400

function body(heading: string, ...paragraphs: string[]): string {
  return `<!doctype html>
<html>
  <body style="font-family: Helvetica, Arial, sans-serif; color: #111; max-width: 560px; margin: 0 auto; padding: 24px;">
    <h1 style="font-size: 24px;">${heading}</h1>
${paragraphs.map((p) => `    <p style="font-size: 16px; line-height: 24px;">${p}</p>`).join('\n')}
  </body>
</html>`
}

const send = (from: string, subject: string, html: string): Step => ({ type: 'send', subject, from, fromName: null, replyTo: null, templateId: null, html, text: null })
const wait = (days: number): Step => ({ type: 'wait', seconds: days * DAY })

export const RECIPES: Recipe[] = [
  {
    id: 'welcome',
    name: 'Welcome series',
    description: 'Three emails over a week for everyone who joins a list.',
    triggerType: 'list_subscribed',
    steps: (from) => [
      send(from, 'Welcome, {{contact.firstName}}', body('Welcome aboard', 'Thanks for signing up. Here is what to expect from us, and how often.', 'Reply to this email any time; a person reads it.')),
      wait(2),
      send(from, 'Getting the most out of it', body('Three things worth knowing', 'Share the tips or links your newest readers ask about most.')),
      wait(5),
      send(from, 'Something to get you started', body('A little something', 'Close the series with an offer, a favourite article or an invitation to reply.')),
    ],
  },
  {
    id: 'follow-up',
    name: 'Follow up after an event',
    description: 'A thank-you the next day when your app records an event.',
    triggerType: 'event',
    triggerEvent: 'order.completed',
    steps: (from) => [
      wait(1),
      send(from, 'How is it going, {{contact.firstName}}?', body('Thanks again', 'A day on, a short note to check everything arrived and works as it should.', 'If anything is off, just reply.')),
    ],
  },
  {
    id: 'win-back',
    name: 'Win back',
    description: 'Two emails for contacts who enter a lapsed segment.',
    triggerType: 'segment_entered',
    steps: (from) => [
      send(from, 'We miss you, {{contact.firstName}}', body('It has been a while', 'Say what is new since they last visited, and give them one good reason to come back.')),
      wait(7),
      send(from, 'Still interested?', body('One last note', 'If these emails are no longer useful, the link below unsubscribes you. No hard feelings.')),
    ],
  },
]

export function findRecipe(id: string | undefined): Recipe | null {
  return RECIPES.find((r) => r.id === id) ?? null
}
