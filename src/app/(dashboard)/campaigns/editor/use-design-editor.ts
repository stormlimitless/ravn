'use client'

import { startTransition, useCallback, useEffect, useRef, useState } from 'react'
import type { CampaignDesign, DesignBlock, DesignStyles } from '@/lib/campaigns/design'
import { autosaveDesignAction } from './actions'

const HISTORY_LIMIT = 50
const DEBOUNCE_MS = 1000

export type SaveStatus = { state: 'clean' | 'pending' | 'saving' | 'saved' | 'error'; message?: string }

type History = { past: CampaignDesign[]; present: CampaignDesign; future: CampaignDesign[] }

export type DesignEditorState = {
  design: CampaignDesign
  text: string
  status: SaveStatus
  canUndo: boolean
  canRedo: boolean
  setBlocks: (blocks: DesignBlock[]) => void
  setStyles: (styles: DesignStyles) => void
  replaceDesign: (design: CampaignDesign) => void
  setText: (text: string) => void
  undo: () => void
  redo: () => void
}

/**
 * The editor's single source of truth: a client-side undo stack over the document, plus a debounced
 * autosave that drives the save indicator. Nothing here renders HTML — the server action re-renders
 * `campaign.html` from the document it just validated, so the saved email can never drift from the
 * saved design.
 */
export function useDesignEditor(campaignId: string, initialDesign: CampaignDesign, initialText: string, seed = false): DesignEditorState {
  const [history, setHistory] = useState<History>({ past: [], present: initialDesign, future: [] })
  const [text, setTextValue] = useState(initialText)
  const [status, setStatus] = useState<SaveStatus>({ state: seed ? 'pending' : 'clean' })
  // What the server already has. Comparing against it rather than counting renders means the mount
  // (which React runs twice in development) never posts the document straight back unchanged, and
  // undoing all the way back to the opening state settles as clean too. `seed` is the exception: a
  // legacy campaign's document only exists in memory until this first save writes it.
  const saved = useRef<{ design: CampaignDesign | null; text: string }>({ design: seed ? null : initialDesign, text: initialText })

  const commit = useCallback((next: (current: CampaignDesign) => CampaignDesign) => {
    setHistory((h) => {
      const present = next(h.present)
      if (present === h.present) return h
      return { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present, future: [] }
    })
  }, [])

  const setBlocks = useCallback((blocks: DesignBlock[]) => commit((d) => (blocks === d.blocks ? d : { ...d, blocks })), [commit])
  const setStyles = useCallback((styles: DesignStyles) => commit((d) => ({ ...d, styles })), [commit])
  const replaceDesign = useCallback((design: CampaignDesign) => commit(() => design), [commit])

  const undo = useCallback(() => {
    setHistory((h) => (h.past.length === 0 ? h : { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future].slice(0, HISTORY_LIMIT) }))
  }, [])

  const redo = useCallback(() => {
    setHistory((h) => (h.future.length === 0 ? h : { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: h.future[0], future: h.future.slice(1) }))
  }, [])

  useEffect(() => {
    const design = history.present
    if (design === saved.current.design && text === saved.current.text) return
    setStatus({ state: 'pending' })
    const handle = setTimeout(() => {
      startTransition(async () => {
        setStatus({ state: 'saving' })
        const result = await autosaveDesignAction({ id: campaignId, design, text })
        if (!result.ok) {
          setStatus({ state: 'error', message: result.error })
          return
        }
        saved.current = { design, text }
        setStatus({ state: 'saved' })
      })
    }, DEBOUNCE_MS)
    return () => clearTimeout(handle)
  }, [campaignId, history.present, text])

  return {
    design: history.present,
    text,
    status,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    setBlocks,
    setStyles,
    replaceDesign,
    setText: setTextValue,
    undo,
    redo,
  }
}
