'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown, Upload, X } from 'lucide-react'
import { Button } from '@/components/ui/button'

type Uploaded = { id: string; name: string; url: string }
type Failed = { name: string; reason: string }
type Result = { uploaded: Uploaded[]; failed: Failed[] }
type Job = { total: number; percent: number; done: boolean; result?: Result; error?: string }

function parseResult(text: string): Result | null {
  try {
    const body = JSON.parse(text) as Partial<Result>
    if (!Array.isArray(body.uploaded) || !Array.isArray(body.failed)) return null
    return { uploaded: body.uploaded, failed: body.failed }
  } catch {
    return null
  }
}

export function UploadSplitButton({ accept, hint, disabled }: { accept: string; hint: string; disabled?: boolean }) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [menu, setMenu] = useState(false)
  const [job, setJob] = useState<Job | null>(null)

  function send(files: File[]) {
    if (files.length === 0) return
    setMenu(false)
    setJob({ total: files.length, percent: 0, done: false })
    const body = new FormData()
    for (const file of files) body.append('files', file)
    // XHR rather than fetch: fetch cannot report upload progress, and the toast's bar is meant
    // to be a real byte count rather than an animation.
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/assets/upload')
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) setJob((j) => (j ? { ...j, percent: Math.round((e.loaded / e.total) * 100) } : j))
    }
    xhr.onload = () => {
      const result = parseResult(xhr.responseText)
      setJob((j) => (j ? { ...j, percent: 100, done: true, result: result ?? undefined, error: result ? undefined : 'The upload failed.' } : j))
      // Re-render the server page so the new files appear in the results behind the toast.
      router.refresh()
    }
    xhr.onerror = () => setJob((j) => (j ? { ...j, done: true, error: 'The upload failed.' } : j))
    xhr.send(body)
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        accept={accept}
        className="hidden"
        onChange={(e) => {
          send([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
      <div className="relative shrink-0">
        <div className="flex items-stretch overflow-hidden rounded-lg">
          <Button type="button" disabled={disabled} onClick={() => input.current?.click()} className="h-10 rounded-none rounded-l-lg bg-teal-600 px-4 text-white hover:bg-teal-700">
            <Upload />Upload
          </Button>
          <div className="w-px bg-teal-700/40" />
          <Button type="button" disabled={disabled} aria-label="More upload options" aria-expanded={menu} onClick={() => setMenu((v) => !v)} className="h-10 rounded-none rounded-r-lg bg-teal-600 px-2 text-white hover:bg-teal-700">
            <ChevronDown />
          </Button>
        </div>
        {menu && (
          <div className="absolute right-0 z-20 mt-1 w-64 rounded-lg border bg-popover p-1 shadow-md">
            <button type="button" onClick={() => input.current?.click()} className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted">Upload files</button>
            <p className="px-2 py-1.5 text-xs text-muted-foreground">{hint}</p>
          </div>
        )}
      </div>
      {job && <UploadToast job={job} onClose={() => setJob(null)} />}
    </>
  )
}

function UploadToast({ job, onClose }: { job: Job; onClose: () => void }) {
  const [copied, setCopied] = useState<string | null>(null)
  const uploaded = job.result?.uploaded ?? []
  const failed = job.result?.failed ?? []

  async function copy(url: string, id: string) {
    // Absolute: the point of copying is to paste the URL into campaign HTML.
    await navigator.clipboard.writeText(new URL(url, window.location.origin).toString())
    setCopied(id)
  }

  return (
    <div className="fixed right-6 bottom-6 z-50 w-80 rounded-xl bg-neutral-900 p-4 text-neutral-100 shadow-xl" role="status" aria-live="polite">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-sm font-medium">{job.error ? 'Upload failed' : job.done ? 'Uploads complete' : 'Uploading'}</p>
        <span className="shrink-0 text-xs tabular-nums text-neutral-400">{job.done ? uploaded.length : 0}/{job.total}</span>
        <button type="button" onClick={onClose} aria-label="Dismiss" className="shrink-0 text-neutral-400 hover:text-neutral-100"><X className="size-4" /></button>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-neutral-700">
        <div className="h-full rounded-full bg-teal-400 transition-all" style={{ width: `${job.percent}%` }} />
      </div>
      {job.error && <p className="mt-2 text-xs text-red-300">{job.error}</p>}
      <div className="mt-3 flex flex-col gap-2">
        {uploaded.map((f) => (
          <div key={f.id} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-xs">{f.name}</span>
            <button type="button" onClick={() => copy(f.url, f.id)} className="shrink-0 text-xs font-medium text-teal-300 hover:underline">
              {copied === f.id ? 'Copied' : 'Copy URL'}
            </button>
          </div>
        ))}
        {failed.map((f) => (
          <div key={f.name} className="flex items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate text-xs">{f.name}</span>
            <span className="shrink-0 text-xs text-red-300">{f.reason}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
