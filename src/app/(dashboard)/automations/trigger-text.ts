import type { Trigger } from '@/lib/automations/schemas'

type Names = { lists: Map<string, string>; segments: Map<string, string> }

const listName = (names: Names, id: string) => names.lists.get(id) ?? 'a list'
const segmentName = (names: Names, id: string) => names.segments.get(id) ?? 'a segment'

export function triggerSummary(trigger: Trigger, names: Names): string {
  switch (trigger.type) {
    case 'event':
      return `Event ${trigger.name}`
    case 'list_subscribed':
      return `Subscribed to ${listName(names, trigger.listId)}`
    case 'segment_entered':
      return `Entered ${segmentName(names, trigger.segmentId)}`
    default:
      return `Left ${segmentName(names, trigger.segmentId)}`
  }
}

export function triggerDescription(trigger: Trigger, names: Names): string {
  switch (trigger.type) {
    case 'event':
      return `Starts when event ${trigger.name} is recorded`
    case 'list_subscribed':
      return `Starts when a contact subscribes to ${listName(names, trigger.listId)}`
    case 'segment_entered':
      return `Starts within a few minutes of a contact entering ${segmentName(names, trigger.segmentId)}`
    default:
      return `Starts within a few minutes of a contact leaving ${segmentName(names, trigger.segmentId)}`
  }
}
