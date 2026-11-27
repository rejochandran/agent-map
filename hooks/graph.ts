// Draws the spawn tree as one SVG, for the surfaces that have `Svg`.
import type { AgentNode, AgentState } from '../types'
import { counts, isWorking, meta, tags, tokens, tree } from './model'

export const COLOR: Record<AgentState, string> = {
  pending: '#a78bfa',
  running: '#34d399',
  waiting: '#fbbf24',
  idle: '#60a5fa',
  completed: '#94a3b8',
  failed: '#f87171',
  killed: '#fb923c',
}

const INDENT = 30
const ROOT_H = 52
const CARD_H = 84
const GAP = 12
const PAD = 14
const LIMIT = 125000

const escape = (s: string) =>
  s
    .replace(/[\u0000-\u001f\u007f\ud800-\udfff￾￿]/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const cut = (s: string, px: number, perChar: number) => {
  const room = Math.max(4, Math.floor(px / perChar))
  return s.length > room ? `${s.slice(0, room - 1)}…` : s
}

const text = (x: number, y: number, cls: string, s: string, extra = '') =>
  `<text x="${x}" y="${y}" class="${cls}"${extra}>${escape(s)}</text>`

function spark(samples: number[], x: number, y: number, w: number, h: number, color: string) {
  if (samples.length < 2) return ''
  const low = Math.min(...samples)
  const span = Math.max(...samples) - low || 1
  const points = samples
    .map((v, i) => {
      const px = x + (i / (samples.length - 1)) * w
      const py = y + h - ((v - low) / span) * h
      return `${px.toFixed(1)},${py.toFixed(1)}`
    })
    .join(' ')
  return `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="1.5" stroke-linejoin="round" opacity="0.85"/>`
}

export function graph(list: readonly AgentNode[], now: number, width: number) {
  const rows = tree(list)
  const total = counts(list)
  const parts: string[] = []
  // Live edges are painted last: siblings share a stem, and theirs must show.
  const edges: string[] = []
  const liveEdges: string[] = []
  // Where each node's card sits, for the edges drawn from it.
  const at = new Map<string, { x: number; bottom: number }>()

  parts.push(
    `<rect x="${PAD}" y="${PAD}" width="${width - PAD * 2}" height="${ROOT_H}" rx="12" fill="url(#root)"/>`,
    text(PAD + 16, PAD + 22, 'title', 'Main session'),
    text(
      PAD + 16,
      PAD + 40,
      'rootmeta',
      cut(
        `${total.background + total.foreground} working · ${list.length} shown · ${tokens(total.tokens)} tok`,
        width - 70,
        6.4,
      ),
    ),
  )
  at.set('', { x: PAD, bottom: PAD + ROOT_H })

  let y = PAD + ROOT_H + GAP
  let size = 0
  let drawn = 0

  for (const { agent: a, depth } of rows) {
    // Past a few levels the indent stops growing, so cards stay readable.
    const x = PAD + INDENT * (Math.min(depth, 5) + 1)
    const w = width - x - PAD
    const color = COLOR[a.status]
    const parent = at.get(a.parentId ?? '') ?? at.get('')!
    const live = isWorking(a)
    const mid = y + CARD_H / 2
    const stem = parent.x + 14

    ;(live ? liveEdges : edges).push(
      `<path d="M${stem} ${parent.bottom} V${mid - 10} Q${stem} ${mid} ${stem + 10} ${mid} H${x}" fill="none" stroke="${live ? color : '#475569'}" stroke-width="${live ? 2 : 1.5}"${live ? ' class="flow"' : ''}/>`,
    )

    const badge = a.status
    const badgeW = badge.length * 6.4 + 16
    const sparkW = w > 330 ? 70 : 0
    const detail = a.activity || (a.lastTool ? `last: ${a.lastTool}` : tags(a).join(' · '))
    const card = [
      `<g><rect x="${x}" y="${y}" width="${w}" height="${CARD_H}" rx="10" fill="#111827" stroke="${live ? color : '#334155'}" stroke-width="${live ? 1.5 : 1}"/>`,
      `<circle cx="${x + 16}" cy="${y + 19}" r="5" fill="${color}"${live ? ' class="pulse"' : ''}/>`,
      text(x + 29, y + 24, 'name', cut(a.name ? `${a.name} · ${a.type}` : a.type, w - badgeW - 48, 7.6)),
      `<rect x="${x + w - badgeW - 10}" y="${y + 10}" width="${badgeW}" height="18" rx="9" fill="${color}" opacity="0.18"/>`,
      text(x + w - badgeW / 2 - 10, y + 23, 'badge', badge, ` fill="${color}"`),
      text(x + 14, y + 42, 'desc', cut(a.description || a.id, w - 28, 6.6)),
      text(x + 14, y + 59, 'meta', cut(meta(a, now).join('  ·  '), w - 28, 6.2)),
      text(x + 14, y + 75, 'dim', cut(detail, w - 36 - sparkW, 6.0)),
      sparkW ? spark(a.samples, x + w - sparkW - 12, y + 64, sparkW, 13, color) : '',
      '</g>',
    ].join('')

    size += card.length + 220
    if (size > LIMIT) break
    parts.push(card)
    at.set(a.id, { x, bottom: y + CARD_H })
    y += CARD_H + GAP
    drawn += 1
  }

  if (drawn < rows.length) {
    parts.push(text(PAD, y + 12, 'dim', `+${rows.length - drawn} more not drawn`))
    y += 22
  }

  const height = y + PAD - GAP
  const style = `
    text{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
    .title{font-size:15px;font-weight:700;fill:#fff}
    .rootmeta{font-size:12px;fill:#e0e7ff}
    .name{font-size:13px;font-weight:600;fill:#f1f5f9}
    .badge{font-size:11px;font-weight:600;text-anchor:middle}
    .desc{font-size:12px;fill:#cbd5e1}
    .meta{font-size:11px;fill:#94a3b8;font-variant-numeric:tabular-nums}
    .dim{font-size:11px;fill:#64748b}
    .pulse{animation:pulse 1.4s ease-in-out infinite}
    .flow{stroke-dasharray:5 5;animation:flow .8s linear infinite}
    @keyframes pulse{50%{opacity:.25}}
    @keyframes flow{to{stroke-dashoffset:-10}}
    @media (prefers-reduced-motion:reduce){.pulse,.flow{animation:none}}`

  const source = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<style>${style}</style>`,
    '<defs><linearGradient id="root" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4f46e5"/><stop offset="1" stop-color="#7c3aed"/></linearGradient></defs>',
    `<rect width="${width}" height="${height}" rx="16" fill="#0b1020"/>`,
    ...edges,
    ...liveEdges,
    ...parts,
    '</svg>',
  ].join('')

  return { source, width, height }
}
