import { expect, test } from 'vitest'
import { AutomationInputSchema } from '@/lib/automations/schemas'
import { findRecipe, RECIPES } from '@/app/(dashboard)/automations/recipes'

test('every recipe produces an automation the save path accepts', () => {
  for (const recipe of RECIPES) {
    const trigger =
      recipe.triggerType === 'event' ? { type: 'event', name: recipe.triggerEvent } : recipe.triggerType === 'list_subscribed' ? { type: 'list_subscribed', listId: 'list1' } : { type: recipe.triggerType, segmentId: 'seg1' }
    const parsed = AutomationInputSchema.safeParse({ name: recipe.name, trigger, steps: recipe.steps('hello@acme.io') })
    expect(parsed.success, `${recipe.id}: ${parsed.error?.message}`).toBe(true)
  }
  expect(findRecipe('welcome')?.name).toBe('Welcome series')
  expect(findRecipe('blank')).toBeNull()
})
