// Pure helpers: no engine calls, so they run anywhere.
import type { AgentNode, AgentState } from '../types'

export const MAX_AGENTS = 60

export const isWorking = (a: AgentNode) =>
  a.status === 'running' || a.status === 'pending' || a.status === 'waiting'

export const isEnded = (a: Pick<AgentNode, 'status'>) =>
  a.status === 'completed' || a.status === 'failed' || a.status === 'killed'

export function counts(list: readonly AgentNode[]) {
  const working = list.filter(isWorking)
  return {
    background: working.filter(a => a.isBackground).length,
    foreground: working.filter(a => !a.isBackground).length,
    idle: list.filter(a => a.status === 'idle').length,
    done: list.filter(a => a.status === 'completed').length,
    failed: list.filter(a => a.status === 'failed' || a.status === 'killed')
      .length,
    tokens: list.reduce((n, a) => n + a.tokens, 0),
    costUsd: list.reduce((n, a) => n + (a.costUsd ?? 0), 0),
  }
}

export const blank = (id: string, now: number): AgentNode => ({
  id,
  type: 'agent',
  description: '',
  status: 'running',
  isBackground: true,
  isTeammate: false,
  startTime: now,
  tokens: 0,
  samples: [],
  tools: 0,
})

/** Changes one agent, adding it first when unseen. Oldest ended ones go first. */
export function upsert(
  list: readonly AgentNode[],
  id: string,
  now: number,
  change: (a: AgentNode) => AgentNode,
): AgentNode[] {
  const found = list.some(a => a.id === id)
  const all = found ? [...list] : [...list, blank(id, now)]
  const next = all.map(a => (a.id === id ? change(a) : a))
  while (next.length > MAX_AGENTS) {
    const oldest = next.findIndex(isEnded)
    next.splice(oldest === -1 ? 0 : oldest, 1)
  }
  return next
}

/** Sets a status, stamping or clearing the end time to match. */
export function withStatus(a: AgentNode, status: AgentState, now: number): AgentNode {
  const next: AgentNode = { ...a, status }
  if (isEnded(next)) next.endTime = a.endTime ?? now
  else delete next.endTime
  return next
}

export type Row = { agent: AgentNode; depth: number; isLast: boolean; rails: boolean[] }

/** Depth-first rows of the spawn tree. An agent whose parent is gone hangs off main. */
export function tree(list: readonly AgentNode[]): Row[] {
  const ids = new Set(list.map(a => a.id))
  const children = new Map<string, AgentNode[]>()
  for (const a of list) {
    const parent = a.parentId && ids.has(a.parentId) ? a.parentId : ''
    children.set(parent, [...(children.get(parent) ?? []), a])
  }
  const rows: Row[] = []
  const walk = (parent: string, depth: number, rails: boolean[]) => {
    const kids = (children.get(parent) ?? []).sort((x, y) => x.startTime - y.startTime)
    kids.forEach((agent, i) => {
      const isLast = i === kids.length - 1
      rows.push({ agent, depth, isLast, rails })
      walk(agent.id, depth + 1, [...rails, !isLast])
    })
  }
  walk('', 0, [])
  return rows
}

/** Active view: live and idle agents, plus ended ones that still have a live one beneath. */
export function visible(list: readonly AgentNode[], showFinished: boolean): AgentNode[] {
  if (showFinished) return [...list]
  const byId = new Map(list.map(a => [a.id, a]))
  const keep = new Set<string>()
  for (const a of list) {
    if (isEnded(a)) continue
    let at: AgentNode | undefined = a
    while (at && !keep.has(at.id)) {
      keep.add(at.id)
      at = at.parentId ? byId.get(at.parentId) : undefined
    }
  }
  return list.filter(a => keep.has(a.id))
}

export const tokens = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n)

export function duration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
  return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`
}

export const shortModel = (m: string) => m.replace(/^.*claude-/, '').replace(/-\d{8}$/, '')

/** The facts line of one agent, shared by the terminal tree and the graph. */
export function meta(a: AgentNode, now: number): string[] {
  const share =
    a.contextWindow && a.tokens ? ` (${Math.round((a.tokens / a.contextWindow) * 100)}%)` : ''
  return [
    duration((a.endTime ?? now) - a.startTime),
    a.model ? shortModel(a.model) : '',
    a.tokens ? `${tokens(a.tokens)} tok${share}` : '',
    a.tools ? `${a.tools} tool${a.tools === 1 ? '' : 's'}` : '',
    a.costUsd ? `~$${a.costUsd.toFixed(2)}` : '',
  ].filter(Boolean)
}

/** How this agent came to be and where it runs. */
export function tags(a: AgentNode): string[] {
  return [
    a.isBackground ? 'background' : 'foreground',
    a.isTeammate ? 'teammate' : '',
    a.workflowRunId ? 'workflow' : '',
    a.spawnedBy ? `via ${a.spawnedBy}` : '',
  ].filter(Boolean)
}

/** One word for each status, and the theme color it is drawn in. */
export const LOOK: Record<AgentNode['status'], { mark: string; color: string; word: string }> = {
  pending: { mark: '◌', color: 'suggestion', word: 'starting' },
  running: { mark: '●', color: 'success', word: 'running' },
  waiting: { mark: '◐', color: 'warning', word: 'waiting' },
  idle: { mark: '○', color: 'suggestion', word: 'idle' },
  completed: { mark: '✓', color: 'inactive', word: 'done' },
  failed: { mark: '✗', color: 'error', word: 'failed' },
  killed: { mark: '■', color: 'warning', word: 'stopped' },
}

export const clip = (s: string, n: number) =>
  s.length > n ? `${s.slice(0, Math.max(1, n - 1))}…` : s

export const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()

/** The most telling string field of a tool input, for a one-line summary. */
export function inputSummary(input: Record<string, unknown>): string {
  for (const key of ['description', 'command', 'pattern', 'file_path', 'path', 'query', 'url', 'prompt', 'skill']) {
    const v = input[key]
    if (typeof v === 'string' && v.trim()) return oneLine(v)
  }
  return ''
}

/** Small token-growth line for the detail card, in one neutral color. */
export function sparkSvg(samples: readonly number[], w: number, h: number, color: string): string {
  if (samples.length < 2) return ''
  const low = Math.min(...samples)
  const span = Math.max(...samples) - low || 1
  const pts = samples
    .map((v, i) => `${((i / (samples.length - 1)) * (w - 2) + 1).toFixed(1)},${(h - 1 - ((v - low) / span) * (h - 2)).toFixed(1)}`)
    .join(' ')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>`
}
