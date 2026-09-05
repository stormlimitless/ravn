'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

export function ImportProgress({ active }: { active: boolean }) {
  const router = useRouter()
  useEffect(() => {
    if (!active) return
    const handle = setInterval(() => router.refresh(), 2000)
    return () => clearInterval(handle)
  }, [active, router])
  return null
}
