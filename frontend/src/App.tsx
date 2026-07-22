import { useMemo, useState } from 'react'
import {
  Activity,
  Braces,
  CheckCircle2,
  Clock3,
  Copy,
  FileJson,
  Globe2,
  Loader2,
  Play,
  Plus,
  Rocket,
  Trash2,
} from 'lucide-react'
import './App.css'

type HeaderRow = {
  id: string
  key: string
  value: string
  enabled: boolean
}

type RequestDraft = {
  method: string
  url: string
  headers: HeaderRow[]
  body: string
  timeoutMs: number
}

type ExecuteResponse = {
  status: number
  status_text: string
  duration_ms: number
  headers: Array<{ key: string; value: string }>
  body: string
  size_bytes: number
}

const sampleCurl = `curl 'https://httpbin.org/post' \\
  -X POST \\
  -H 'content-type: application/json' \\
  -H 'x-client: api-workbench' \\
  --data-raw '{"hello":"world","from":"curl"}'`

const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']

const initialRequest: RequestDraft = {
  method: 'GET',
  url: 'https://httpbin.org/get',
  headers: [createHeader('accept', 'application/json')],
  body: '',
  timeoutMs: 30000,
}

function createHeader(key = '', value = '', enabled = true): HeaderRow {
  return {
    id: crypto.randomUUID(),
    key,
    value,
    enabled,
  }
}

function shellWords(input: string): string[] {
  const words: string[] = []
  let current = ''
  let quote: 'single' | 'double' | null = null
  let escaping = false

  const normalized = input.replace(/\\\r?\n/g, ' ')

  for (const char of normalized) {
    if (escaping) {
      current += char
      escaping = false
      continue
    }

    if (char === '\\' && quote !== 'single') {
      escaping = true
      continue
    }

    if (char === "'" && quote !== 'double') {
      quote = quote === 'single' ? null : 'single'
      continue
    }

    if (char === '"' && quote !== 'single') {
      quote = quote === 'double' ? null : 'double'
      continue
    }

    if (/\s/.test(char) && !quote) {
      if (current) {
        words.push(current)
        current = ''
      }
      continue
    }

    current += char
  }

  if (current) {
    words.push(current)
  }

  return words
}

function parseCurl(curl: string): Partial<RequestDraft> {
  const tokens = shellWords(curl.trim())
  const start = tokens[0] === 'curl' ? 1 : 0
  let method = ''
  let url = ''
  let body = ''
  const headers: HeaderRow[] = []

  for (let index = start; index < tokens.length; index += 1) {
    const token = tokens[index]
    const next = tokens[index + 1]

    if (token === '-X' || token === '--request') {
      method = next?.toUpperCase() ?? method
      index += 1
      continue
    }

    if (token.startsWith('-X') && token.length > 2) {
      method = token.slice(2).toUpperCase()
      continue
    }

    if (token === '-H' || token === '--header') {
      if (next) {
        const separator = next.indexOf(':')
        if (separator >= 0) {
          headers.push(
            createHeader(next.slice(0, separator).trim(), next.slice(separator + 1).trim()),
          )
        }
      }
      index += 1
      continue
    }

    if (token === '-d' || token === '--data' || token === '--data-raw' || token === '--data-binary') {
      body = next ?? ''
      if (!method) {
        method = 'POST'
      }
      index += 1
      continue
    }

    if (token.startsWith('http://') || token.startsWith('https://')) {
      url = token
      continue
    }
  }

  return {
    method: method || (body ? 'POST' : 'GET'),
    url,
    headers: headers.length ? headers : undefined,
    body,
  }
}

function prettyJson(value: string) {
  try {
    return JSON.stringify(JSON.parse(value), null, 2)
  } catch {
    return value
  }
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function statusTone(status?: number) {
  if (!status) return 'text-slate-300 bg-slate-800/80 border-slate-700'
  if (status < 300) return 'text-emerald-200 bg-emerald-500/15 border-emerald-400/30'
  if (status < 400) return 'text-sky-200 bg-sky-500/15 border-sky-400/30'
  if (status < 500) return 'text-amber-200 bg-amber-500/15 border-amber-400/30'
  return 'text-rose-200 bg-rose-500/15 border-rose-400/30'
}

function App() {
  const [curl, setCurl] = useState(sampleCurl)
  const [request, setRequest] = useState<RequestDraft>(initialRequest)
  const [response, setResponse] = useState<ExecuteResponse | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)

  const enabledHeaders = useMemo(
    () => request.headers.filter((header) => header.enabled && header.key.trim()),
    [request.headers],
  )

  const applyCurl = () => {
    const parsed = parseCurl(curl)
    setRequest((current) => ({
      ...current,
      method: parsed.method ?? current.method,
      url: parsed.url || current.url,
      headers: parsed.headers ?? current.headers,
      body: parsed.body ?? current.body,
    }))
  }

  const updateHeader = (id: string, patch: Partial<HeaderRow>) => {
    setRequest((current) => ({
      ...current,
      headers: current.headers.map((header) =>
        header.id === id ? { ...header, ...patch } : header,
      ),
    }))
  }

  const removeHeader = (id: string) => {
    setRequest((current) => ({
      ...current,
      headers: current.headers.filter((header) => header.id !== id),
    }))
  }

  const execute = async () => {
    setLoading(true)
    setError('')
    setResponse(null)

    try {
      const res = await fetch('/api/execute', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          method: request.method,
          url: request.url,
          headers: enabledHeaders,
          body: request.body,
          timeout_ms: request.timeoutMs,
        }),
      })

      const payload = await res.json()
      if (!res.ok) {
        throw new Error(payload.message || 'Request failed')
      }

      setResponse(payload)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : String(requestError))
    } finally {
      setLoading(false)
    }
  }

  const copyResponse = async () => {
    if (!response) return
    await navigator.clipboard.writeText(response.body)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1200)
  }

  return (
    <main className="min-h-screen px-8 py-6 text-slate-100">
      <header className="mx-auto mb-6 flex max-w-[1500px] items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-400/15 text-cyan-200 ring-1 ring-cyan-300/20">
            <Rocket size={25} />
          </div>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-tight">API Workbench</h1>
              <span className="rounded-full border border-cyan-300/20 bg-cyan-300/10 px-2.5 py-1 text-xs font-medium text-cyan-100">
                Rust + React
              </span>
            </div>
            <p className="text-sm text-slate-400">Paste cURL, tune request details, execute from a local proxy.</p>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-slate-300">
          <Activity size={16} className="text-emerald-300" /> Local web client only
        </div>
      </header>

      <section className="mx-auto grid max-w-[1500px] grid-cols-[420px_minmax(0,1fr)] gap-5">
        <aside className="glass-panel overflow-hidden rounded-3xl">
          <div className="border-b border-white/10 px-5 py-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <FileJson size={18} className="text-cyan-200" /> cURL Extractor
            </div>
            <p className="mt-1 text-xs text-slate-400">Supports common curl flags: -X, -H, -d, --data-raw.</p>
          </div>
          <div className="p-5">
            <textarea
              className="mono h-[315px] w-full resize-none rounded-2xl border border-slate-700/80 bg-slate-950/70 p-4 text-sm leading-6 text-slate-200 shadow-inner focus:border-cyan-300/60"
              value={curl}
              onChange={(event) => setCurl(event.target.value)}
              spellCheck={false}
            />
            <button
              type="button"
              onClick={applyCurl}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-cyan-300 px-4 py-3 font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:bg-cyan-200"
            >
              <Braces size={18} /> Extract into request
            </button>
          </div>
        </aside>

        <section className="grid min-w-0 grid-rows-[auto_minmax(0,1fr)] gap-5">
          <div className="glass-panel rounded-3xl p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold">Request Builder</h2>
                <p className="text-sm text-slate-400">Modify URL, method, headers and body before sending.</p>
              </div>
              <button
                type="button"
                onClick={execute}
                disabled={loading || !request.url.trim()}
                className="flex min-w-36 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-300 to-cyan-300 px-5 py-3 font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? <Loader2 size={18} className="animate-spin" /> : <Play size={18} />}
                Send
              </button>
            </div>

            <div className="grid grid-cols-[150px_minmax(0,1fr)_120px] gap-3">
              <select
                className="rounded-2xl border border-slate-700/80 bg-slate-950/70 px-4 py-3 text-sm font-semibold text-cyan-100 focus:border-cyan-300/60"
                value={request.method}
                onChange={(event) => setRequest((current) => ({ ...current, method: event.target.value }))}
              >
                {methods.map((method) => (
                  <option key={method}>{method}</option>
                ))}
              </select>
              <div className="relative">
                <Globe2 className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={18} />
                <input
                  className="w-full rounded-2xl border border-slate-700/80 bg-slate-950/70 py-3 pl-11 pr-4 text-sm text-slate-100 focus:border-cyan-300/60"
                  value={request.url}
                  onChange={(event) => setRequest((current) => ({ ...current, url: event.target.value }))}
                  placeholder="https://api.example.com/resource"
                />
              </div>
              <input
                className="rounded-2xl border border-slate-700/80 bg-slate-950/70 px-4 py-3 text-sm text-slate-100 focus:border-cyan-300/60"
                type="number"
                min={500}
                max={120000}
                value={request.timeoutMs}
                onChange={(event) =>
                  setRequest((current) => ({ ...current, timeoutMs: Number(event.target.value) }))
                }
                title="Timeout in milliseconds"
              />
            </div>
          </div>

          <div className="grid min-h-[610px] grid-cols-2 gap-5">
            <div className="glass-panel flex min-w-0 flex-col rounded-3xl">
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
                <div>
                  <h2 className="text-base font-semibold">Headers</h2>
                  <p className="text-xs text-slate-400">Toggle, edit or add request headers.</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setRequest((current) => ({ ...current, headers: [...current.headers, createHeader()] }))
                  }
                  className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-200 hover:bg-white/10"
                >
                  <Plus size={16} /> Add
                </button>
              </div>
              <div className="max-h-[250px] space-y-2 overflow-auto p-4">
                {request.headers.map((header) => (
                  <div key={header.id} className="grid grid-cols-[28px_minmax(0,1fr)_minmax(0,1.3fr)_32px] gap-2">
                    <input
                      type="checkbox"
                      className="h-5 w-5 self-center accent-cyan-300"
                      checked={header.enabled}
                      onChange={(event) => updateHeader(header.id, { enabled: event.target.checked })}
                    />
                    <input
                      className="rounded-xl border border-slate-700/80 bg-slate-950/70 px-3 py-2 text-sm text-slate-100 focus:border-cyan-300/60"
                      value={header.key}
                      onChange={(event) => updateHeader(header.id, { key: event.target.value })}
                      placeholder="Header"
                    />
                    <input
                      className="rounded-xl border border-slate-700/80 bg-slate-950/70 px-3 py-2 text-sm text-slate-100 focus:border-cyan-300/60"
                      value={header.value}
                      onChange={(event) => updateHeader(header.id, { value: event.target.value })}
                      placeholder="Value"
                    />
                    <button
                      type="button"
                      onClick={() => removeHeader(header.id)}
                      className="rounded-xl border border-rose-300/10 bg-rose-400/5 text-rose-200 hover:bg-rose-400/10"
                      aria-label="Remove header"
                    >
                      <Trash2 size={15} className="mx-auto" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex min-h-0 flex-1 flex-col border-t border-white/10">
                <div className="flex items-center justify-between px-5 py-4">
                  <div>
                    <h2 className="text-base font-semibold">Body</h2>
                    <p className="text-xs text-slate-400">Raw body. JSON can be formatted locally.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRequest((current) => ({ ...current, body: prettyJson(current.body) }))}
                    className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-200 hover:bg-white/10"
                  >
                    Pretty JSON
                  </button>
                </div>
                <textarea
                  className="mono mx-4 mb-4 min-h-0 flex-1 resize-none rounded-2xl border border-slate-700/80 bg-slate-950/70 p-4 text-sm leading-6 text-slate-200 focus:border-cyan-300/60"
                  value={request.body}
                  onChange={(event) => setRequest((current) => ({ ...current, body: event.target.value }))}
                  spellCheck={false}
                  placeholder='{"name":"value"}'
                />
              </div>
            </div>

            <div className="glass-panel flex min-w-0 flex-col rounded-3xl">
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
                <div>
                  <h2 className="text-base font-semibold">Response</h2>
                  <p className="text-xs text-slate-400">Status, timing, headers and body from Rust proxy.</p>
                </div>
                <button
                  type="button"
                  onClick={copyResponse}
                  disabled={!response}
                  className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-200 hover:bg-white/10 disabled:opacity-40"
                >
                  {copied ? <CheckCircle2 size={16} /> : <Copy size={16} />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>

              <div className="flex flex-wrap gap-2 p-4">
                <span className={`rounded-full border px-3 py-1 text-sm font-semibold ${statusTone(response?.status)}`}>
                  {response ? `${response.status} ${response.status_text}` : 'No response'}
                </span>
                <span className="flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-sm text-slate-300">
                  <Clock3 size={14} /> {response ? `${response.duration_ms} ms` : '--'}
                </span>
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-sm text-slate-300">
                  {response ? formatBytes(response.size_bytes) : '--'}
                </span>
              </div>

              {error ? (
                <div className="mx-4 rounded-2xl border border-rose-300/20 bg-rose-500/10 p-4 text-sm text-rose-100">
                  {error}
                </div>
              ) : null}

              <div className="mx-4 mb-4 grid max-h-36 grid-cols-[150px_minmax(0,1fr)] gap-x-3 gap-y-1 overflow-auto rounded-2xl border border-white/10 bg-slate-950/50 p-3 text-xs">
                {response?.headers.length ? (
                  response.headers.map((header) => (
                    <div key={`${header.key}-${header.value}`} className="contents">
                      <span className="truncate text-slate-400">{header.key}</span>
                      <span className="truncate text-slate-200">{header.value}</span>
                    </div>
                  ))
                ) : (
                  <span className="col-span-2 text-slate-500">Response headers will appear here.</span>
                )}
              </div>

              <pre className="mono mx-4 mb-4 min-h-0 flex-1 overflow-auto rounded-2xl border border-slate-700/80 bg-slate-950/80 p-4 text-sm leading-6 text-slate-200">
                {response ? prettyJson(response.body) : 'Send a request to inspect response body.'}
              </pre>
            </div>
          </div>
        </section>
      </section>
    </main>
  )
}

export default App
