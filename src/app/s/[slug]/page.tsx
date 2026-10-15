import { notFound } from 'next/navigation'
import { getPublishedSurveyBySlug } from '@/lib/surveys/surveys'
import { parseSurveyQuestions } from '@/lib/surveys/schemas'
import { SurveyRenderer } from './survey-renderer'

// Queries Prisma at request time — must never be picked up by the Docker build's
// static-generation pass, same reasoning as src/app/(auth)/login/page.tsx.
export const dynamic = 'force-dynamic'

export default async function PublicSurveyPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ embed?: string }> }) {
  const { slug } = await params
  const { embed } = await searchParams
  const survey = await getPublishedSurveyBySlug(slug)
  if (!survey) notFound()
  const questions = parseSurveyQuestions(survey.questions)

  return (
    <div className={embed ? 'p-4' : 'flex min-h-screen items-center justify-center bg-muted p-6'}>
      <SurveyRenderer
        slug={survey.slug}
        heading={survey.heading}
        description={survey.description}
        collectEmail={survey.collectEmail}
        questions={questions}
        thankYouMessage={survey.thankYouMessage}
      />
    </div>
  )
}
