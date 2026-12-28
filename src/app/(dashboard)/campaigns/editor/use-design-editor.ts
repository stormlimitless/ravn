'use client'

import { startTransition, useCallback, useEffect, useRef, useState } from 'react'
import type { CampaignDesign, DesignBlock, DesignStyles } from '@/lib/campaigns/design'

const HISTORY_LIMIT = 50
const DEBOUNCE_MS = 1000
/** A pause this long ends a run of typing, so undo steps back a phrase rather than a letter. */
const COALESCE_MS = 1200

export type SaveStatus = { state: 'clean' | 'pending' | 'saving' | 'saved' | 'error'; message?: string }

type History = { past: CampaignDesign[]; present: CampaignDesign; future: CampaignDesign[] }

export type DesignEditorState = {
  design: CampaignDesign
  text: string
  status: SaveStatus
  canUndo: boolean
  canRedo: boolean
  /**
   * `coalesce` groups consecutive changes under one undo entry — typing passes the block's id, so
   * a run of keystrokes collapses into a single step instead of flushing the 50-deep history.
   */
  setBlocks: (blocks: DesignBlock[], coalesce?: string) => void
  setStyles: (styles: DesignStyles) => void
  replaceDesign: (design: CampaignDesign) => void
  setText: (text: string) => void
  undo: () => void
  redo: () => void
  /** Saves now instead of waiting for the debounce, or at all when autosave is off. */
  saveNow: () => void
}

export type DesignSaver = (design: CampaignDesign, text: string) => Promise<{ ok: true } | { ok: false; error: string }>

/**
 * The editor's single source of truth: a client-side undo stack over the document, plus a debounced
 * autosave that drives the save indicator. Nothing here renders HTML — the server action re-renders
 * `campaign.html` from the document it just validated, so the saved email can never drift from the
 * saved design.
 */
export function useDesignEditor(save: DesignSaver, initialDesign: CampaignDesign, initialText: string, { seed = false, autosave = true }: { seed?: boolean; autosave?: boolean } = {}): DesignEditorState {
  const [history, setHistory] = useState<History>({ past: [], present: initialDesign, future: [] })
  const [text, setTextValue] = useState(initialText)
  const [status, setStatus] = useState<SaveStatus>({ state: seed ? 'pending' : 'clean' })
  // What the server already has. Comparing against it rather than counting renders means the mount
  // (which React runs twice in development) never posts the document straight back unchanged, and
  // undoing all the way back to the opening state settles as clean too. `seed` is the exception: a
  // legacy campaign's document only exists in memory until this first save writes it.
  const saved = useRef<{ design: CampaignDesign | null; text: string }>({ design: seed ? null : initialDesign, text: initialText })

  // What the last commit was grouped under, and when: a pause starts a new undo entry even when
  // the edit is still in the same block.
  const run = useRef<{ key: string; at: number } | null>(null)

  const commit = useCallback((next: (current: CampaignDesign) => CampaignDesign, coalesce?: string) => {
    const now = Date.now()
    const merge = coalesce !== undefined && run.current?.key === coalesce && now - run.current.at < COALESCE_MS
    run.current = coalesce === undefined ? null : { key: coalesce, at: now }
    setHistory((h) => {
      const present = next(h.present)
      if (present === h.present) return h
      if (merge) return { ...h, present, future: [] }
      return { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present, future: [] }
    })
  }, [])

  const setBlocks = useCallback((blocks: DesignBlock[], coalesce?: string) => commit((d) => (blocks === d.blocks ? d : { ...d, blocks }), coalesce), [commit])
  const setStyles = useCallback((styles: DesignStyles) => commit((d) => ({ ...d, styles })), [commit])
  const replaceDesign = useCallback((design: CampaignDesign) => commit(() => design), [commit])

  const undo = useCallback(() => {
    run.current = null
    setHistory((h) => (h.past.length === 0 ? h : { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future].slice(0, HISTORY_LIMIT) }))
  }, [])

  const redo = useCallback(() => {
    run.current = null
    setHistory((h) => (h.future.length === 0 ? h : { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: h.future[0], future: h.future.slice(1) }))
  }, [])

  // The caller's function changes identity every render; the latest one is read when a save runs.
  const saver = useRef(save)
  useEffect(() => {
    saver.current = save
  })

  const persist = useCallback((design: CampaignDesign, text: string) => {
    startTransition(async () => {
      setStatus({ state: 'saving' })
      const result = await saver.current(design, text)
      if (!result.ok) {
        setStatus({ state: 'error', message: result.error })
        return
      }
      saved.current = { design, text }
      setStatus({ state: 'saved' })
    })
  }, [])

  useEffect(() => {
    const design = history.present
    if (design === saved.current.design && text === saved.current.text) return
    setStatus({ state: 'pending' })
    if (!autosave) return
    const handle = setTimeout(() => persist(design, text), DEBOUNCE_MS)
    return () => clearTimeout(handle)
  }, [autosave, persist, history.present, text])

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
    saveNow: () => persist(history.present, text),
  }
}
