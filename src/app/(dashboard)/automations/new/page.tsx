import { PageHeader } from '@/components/page-header'
import { requireOrg } from '@/lib/auth/current-user'
import { AutomationEditor } from '../automation-editor'
import { editorData, STARTER_HTML } from '../editor-data'
import { RecipePicker } from '../recipe-picker'
import { findRecipe } from '../recipes'

export default async function NewAutomationPage({ searchParams }: { searchParams: Promise<{ recipe?: string }> }) {
  const { org } = await requireOrg()
  const { recipe: recipeId } = await searchParams
  const data = await editorData(org.id)
  const recipe = findRecipe(recipeId)
  return (
    <>
      <PageHeader title={recipe ? `New automation: ${recipe.name}` : 'New automation'} description={recipe?.description ?? 'Nothing runs until you turn it on.'} />
      {!recipeId && (
        <section className="mb-8 space-y-3">
          <h2 className="text-sm font-medium text-muted-foreground">Start from a recipe, or build it yourself below</h2>
          <RecipePicker blank={false} />
        </section>
      )}
      <AutomationEditor
        mode="create"
        initial={{
          id: '',
          name: recipe?.name ?? '',
          triggerType: recipe?.triggerType ?? 'list_subscribed',
          triggerEvent: recipe?.triggerEvent ?? '',
          triggerListId: data.lists[0]?.id ?? '',
          triggerSegmentId: recipe?.triggerType === 'segment_entered' ? (data.segments[0]?.id ?? '') : '',
          reentry: 'once',
          steps: recipe?.steps(data.defaultFrom) ?? [],
        }}
        lists={data.lists}
        segments={data.segments}
        templates={data.templates}
        identities={data.identities}
        defaultFrom={data.defaultFrom}
        starterHtml={STARTER_HTML}
      />
    </>
  )
}
