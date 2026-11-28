// The drawing of one limit, as plain SVG text: nothing of the engine here, so it is tested and previewed on its own.
import type { Limit } from '../types'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

export const WINDOWS: Record<string, { name: string; length: number }> = {
  five_hour: { name: '5h', length: 5 * HOUR },
  seven_day: { name: 'Week', length: 7 * DAY },
}
// Every word the bar shows, in French and in English.
const WORDS = {
  fr: {
    days: ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'],
    hm: (h: number, m: number) => `${h}h${m === 0 ? '' : String(m).padStart(2, '0')}`,
    in: (n: string) => `dans ${n}`,
    hours: (h: number, m: number) => `${h} h ${String(m).padStart(2, '0')}`,
    days_: (d: number, h: number) => `${d} j ${h} h`,
    ago: (n: string) => `lu il y a ${n}`,
    readAt: (t: string) => `lu à ${t}`,
    ReadAt: (t: string) => `Lu à ${t}`,
    notYet: 'pas encore lu',
    reached: 'limite atteinte',
    dry: (t: string) => `à sec ${t}`,
    used: (name: string, n: number) => `${name} : ${n} % utilisés`,
    even: (n: number) => `Rythme régulier : ${n} % (part du temps écoulée)`,
    dryBefore: (t: string) => `À ce rythme : ${t}, avant la remise à zéro`,
    lasts: 'À ce rythme : ça tient jusqu’à la remise à zéro',
    resets: (t: string, left: string) => `Remise à zéro : ${t}, ${left}`,
    pace: (n: number) => `rythme ${n} %`,
  },
  en: {
    days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    hm: (h: number, m: number) => `${h}:${String(m).padStart(2, '0')}`,
    in: (n: string) => `in ${n}`,
    hours: (h: number, m: number) => `${h} h ${String(m).padStart(2, '0')}`,
    days_: (d: number, h: number) => `${d} d ${h} h`,
    ago: (n: string) => `read ${n} ago`,
    readAt: (t: string) => `read at ${t}`,
    ReadAt: (t: string) => `Read at ${t}`,
    notYet: 'not read yet',
    reached: 'limit reached',
    // As short as the French: a longer one is cut off at the bar's right edge.
    dry: (t: string) => `empty ${t}`,
    used: (name: string, n: number) => `${name}: ${n}% used`,
    even: (n: number) => `Even pace: ${n}% (share of the time gone)`,
    dryBefore: (t: string) => `At this pace: ${t}, before the reset`,
    lasts: 'At this pace: it lasts until the reset',
    resets: (t: string, left: string) => `Resets: ${t}, ${left}`,
    pace: (n: number) => `pace ${n}%`,
  },
}
export type Lang = keyof typeof WORDS
// The PC's language as the runtime reports it (fr-FR on a French Windows): French for any French, English otherwise.
// An object, so the tests can pin it whatever the PC they run on.
export const LANGUAGE: { current: Lang } = {
  current: (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase().startsWith('fr') ? 'fr' : 'en'
    } catch {
      return 'en'
    }
  })(),
}

// How long a change rolls on screen.
export const ROLL = 2_500
// A figure older than this is drawn faded, with its age.
export const STALE = 3 * MINUTE

// Where usage would be if spent evenly over the window, 0 to 100: the mark not to pass right now.
export const expectedPercent = (kind: string, resetsAt: string | undefined, now: number) => {
  const w = WINDOWS[kind]
  if (!w || !resetsAt) return undefined
  const left = Date.parse(resetsAt) - now
  return Math.max(0, Math.min(100, (1 - left / w.length) * 100))
}

// When the window runs dry at the pace so far, if that comes before its reset.
export const runsDryAt = (kind: string, used: number, resetsAt: string | undefined, now: number) => {
  const w = WINDOWS[kind]
  if (!w || !resetsAt || used <= 0) return undefined
  const reset = Date.parse(resetsAt)
  const elapsed = w.length - (reset - now)
  // The first tenth of a window is a burst more than a pace.
  if (elapsed < w.length * 0.1) return undefined
  if (used >= 100) return now
  const at = now + ((100 - used) * elapsed) / used
  return at < reset - 10 * MINUTE ? at : undefined
}

type Rgb = readonly [number, number, number]
// Green, yellow, orange, red, dark red: the further past the pace, the redder.
const PALETTE: Record<'dark' | 'light', readonly Rgb[]> = {
  dark: [[0x43, 0xc4, 0x7e], [0xe8, 0xb2, 0x3f], [0xf0, 0x86, 0x3a], [0xe8, 0x45, 0x3c], [0xa8, 0x1c, 0x24]],
  light: [[0x1e, 0x8a, 0x50], [0xa0, 0x6b, 0x00], [0xc0, 0x55, 0x10], [0xc8, 0x2c, 0x22], [0x86, 0x10, 0x16]],
}
// Points past the pace where each color is pure.
const STOPS = [-5, 0, 4, 8, 15]
const mix = (a: Rgb, b: Rgb, t: number) =>
  '#' + a.map((v, i) => Math.round(v + (b[i]! - v) * t).toString(16).padStart(2, '0')).join('')

// Green 5 points under the tick, yellow on it, orange 4 past, red 8 past, dark red 15 past, blended between.
// Without a tick (no reset time), the share used alone: green at 0 %, yellow at 50 %, dark red at 100 %.
export const paceColor = (used: number, expected?: number, theme: 'dark' | 'light' = 'dark') => {
  const c = PALETTE[theme]
  const d = used >= 100 ? 15 : expected === undefined ? (used - 50) / (50 / 15) : used - expected
  if (d <= STOPS[0]!) return mix(c[0]!, c[0]!, 0)
  const i = STOPS.findIndex(s => d <= s)
  if (i === -1) return mix(c[4]!, c[4]!, 0)
  return mix(c[i - 1]!, c[i]!, (d - STOPS[i - 1]!) / (STOPS[i]! - STOPS[i - 1]!))
}

const hm = (d: Date, lang: Lang) => WORDS[lang].hm(d.getHours(), d.getMinutes())
// '19h30' today, 'Jeu. 15h' another day ('19:30', 'Thu 15:00' in English).
const when = (t: number, now: number, lang: Lang = LANGUAGE.current) => {
  const d = new Date(t)
  return d.toDateString() === new Date(now).toDateString() ? hm(d, lang) : `${WORDS[lang].days[d.getDay()]} ${hm(d, lang)}`
}
export const resetLabel = (iso: string | undefined, now: number, lang: Lang = LANGUAGE.current) => (iso ? when(Date.parse(iso), now, lang) : '')

export const countdown = (ms: number, lang: Lang = LANGUAGE.current) => {
  const w = WORDS[lang]
  const min = Math.max(1, Math.round(ms / MINUTE))
  if (min < 60) return w.in(`${min} min`)
  if (min < 24 * 60) return w.in(w.hours(Math.floor(min / 60), min % 60))
  return w.in(w.days_(Math.floor(min / (24 * 60)), Math.floor((min % (24 * 60)) / 60)))
}

const ago = (ms: number, lang: Lang) => {
  const min = Math.round(ms / MINUTE)
  return WORDS[lang].ago(min < 60 ? `${min} min` : `${Math.round(min / 60)} h`)
}

// Everything one limit's drawing says, worked out from the figures and the clock.
export type Meter = {
  name: string
  percent: number
  // The figure a change rolls from; absent, no roll.
  from?: number
  expected?: number
  dark: string
  light: string
  reset: string
  // The second line: when it runs dry, its age if old, or the time left before the reset.
  note: string
  isWarning: boolean
  // The second line under the pointer.
  hover: string
  // Above the tick under the pointer.
  paceText: string
  title: string
  isUnknown: boolean
  isStale: boolean
  // A light sweeps along the used part now and then; a phone may draw the SVG as a still image.
  isShining: boolean
}

export const view = (l: Limit, now: number, isAnimated: boolean, lang: Lang = LANGUAGE.current): Meter => {
  const w = WORDS[lang]
  const name = WINDOWS[l.kind]?.name ?? l.kind
  if (l.isUnknown) {
    return {
      name, percent: 0, dark: '#8a877f', light: '#8a877f', reset: '', note: w.notYet, isWarning: false,
      hover: w.notYet, paceText: '', title: `${name}${lang === 'fr' ? ' :' : ':'} ${w.notYet}`, isUnknown: true, isStale: false, isShining: false,
    }
  }
  // To a tenth: a drawing that changes reloads its frame, which would replay a roll.
  const pace = expectedPercent(l.kind, l.resetsAt, now)
  const expected = pace === undefined ? undefined : Math.round(pace * 10) / 10
  const reset = resetLabel(l.resetsAt, now, lang)
  const left = l.resetsAt === undefined ? undefined : Date.parse(l.resetsAt) - now
  const dry = runsDryAt(l.kind, l.percentUsed, l.resetsAt, now)
  // The 5h window's runout to ten minutes, the week's to the hour.
  const step = l.kind === 'five_hour' ? 10 * MINUTE : HOUR
  const dryText = dry === undefined ? undefined : dry <= now ? w.reached : w.dry(when(Math.round(dry / step) * step, now, lang))
  const isStale = l.at !== undefined && now - l.at > STALE
  const at = l.at === undefined ? '' : hm(new Date(l.at), lang)
  const read = at === '' ? '' : w.readAt(at)
  return {
    name,
    percent: l.percentUsed,
    ...(isAnimated && l.was !== undefined && l.changedAt !== undefined && now - l.changedAt < ROLL ? { from: l.was } : {}),
    ...(expected === undefined ? {} : { expected }),
    dark: paceColor(l.percentUsed, expected, 'dark'),
    light: paceColor(l.percentUsed, expected, 'light'),
    reset,
    note: dryText ?? (isStale && l.at !== undefined ? ago(now - l.at, lang) : left === undefined ? '' : countdown(left, lang)),
    isWarning: dryText !== undefined,
    hover: isStale && l.at !== undefined ? ago(now - l.at, lang) : read,
    paceText: expected === undefined ? '' : w.pace(Math.round(expected)),
    title: [
      w.used(name, Math.round(l.percentUsed)),
      expected === undefined ? '' : w.even(Math.round(expected)),
      expected === undefined ? '' : dryText ? w.dryBefore(dryText) : w.lasts,
      reset === '' || left === undefined ? '' : w.resets(reset, countdown(left, lang)),
      l.at === undefined ? '' : isStale ? ago(now - l.at, lang) : w.ReadAt(at),
    ].filter(Boolean).join('\n'),
    isUnknown: false,
    isStale,
    isShining: isAnimated && !isStale && l.percentUsed > 0,
  }
}

export const H = 34
const FONT = `'Bahnschrift', 'DIN Alternate', 'Barlow', 'Segoe UI', system-ui, sans-serif`
// The odometer: one strip of 0-9 twice per digit, scrolled to show it.
const COL = 11
const PITCH = 22
const BASE = 24.5
const EASE = 'cubic-bezier(.2,.85,.15,1)'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
// A share of the gauge, 0 to 1, for the CSS lengths below.
const fr = (n: number) => (Math.max(0, Math.min(100, n)) / 100).toFixed(4)

// The figure's digits, right-aligned at x 44; with `from`, each rolls there like a drum, lower ones last.
const drum = (to: number, from: number | undefined) => {
  const b = String(Math.round(Math.max(0, to)))
  const a = from === undefined ? undefined : String(Math.round(Math.max(0, from)))
  const isUp = from === undefined || to >= from
  const strip = Array.from({ length: 20 }, (_, i) => `<text y="${BASE + i * PITCH}">${i % 10}</text>`).join('')
  const cols: string[] = []
  const css: string[] = []
  for (let i = 0; i < Math.max(b.length, a?.length ?? 0); i++) {
    const nd = b[b.length - 1 - i]
    const od = a?.[a.length - 1 - i]
    const x = 44 - (i + 0.5) * COL
    const dur = i === 0 ? 0.9 : 0.75
    if (nd === undefined) {
      // A digit the new figure no longer has fades out where it was.
      cols.push(`<g class="dg x${i}" transform="translate(${x} 0)"><g style="transform:translateY(${-Number(od) * PITCH}px)">${strip}</g></g>`)
      css.push(`.x${i}{opacity:0;animation:out${i} .5s ease-in both}@keyframes out${i}{from{opacity:1}}`)
      continue
    }
    let t = Number(nd)
    let s = od === undefined ? undefined : Number(od)
    if (s !== undefined && isUp && t < s) t += 10
    if (s !== undefined && !isUp && t > s) s += 10
    cols.push(`<g class="dg" transform="translate(${x} 0)"><g class="r${i}" style="transform:translateY(${-t * PITCH}px)">${strip}</g></g>`)
    if (a !== undefined && s === undefined) css.push(`.r${i}{animation:in${i} .6s ${EASE} both}@keyframes in${i}{from{opacity:0;transform:translateY(${-t * PITCH + 8}px)}}`)
    else if (s !== undefined && s !== t) css.push(`.r${i}{animation:r${i} ${dur}s ${EASE} both}@keyframes r${i}{from{transform:translateY(${-s * PITCH}px)}}`)
  }
  return { svg: `<g clip-path="url(#num)">${cols.join('')}</g>`, css: css.join('') }
}

// One limit: its name, the gauge (time gone hatched, use solid, use past the even pace striped, a tick at the pace),
// the figure, the reset and a second line. The frame's width sets every length (--g, the gauge; --rb, where the
// right block starts) and picks the layout: a narrow frame drops the second line, then the reset.
export const meter = (m: Meter) => {
  const p = Math.max(0, Math.min(100, m.percent))
  const e = m.expected
  const isOver = e !== undefined && p > e
  const from = m.from === undefined ? undefined : Math.max(0, Math.min(100, m.from))
  const isFlash = from !== undefined && from > 0 && p > from
  const value = m.isUnknown ? { svg: `<text class="d" x="44" y="${BASE}" text-anchor="end">—</text>`, css: '' } : drum(m.percent, m.from)
  const anchor = e === undefined ? 'middle' : e < 18 ? 'start' : e > 82 ? 'end' : 'middle'
  const at = (share: string) => `calc(40px + var(--g) * ${share})`
  const css = [
    `svg{--g:calc(100% - 202px);--rb:calc(100% - 150px);--ink:#ece8df;--mut:#a29d92;--trk:rgba(236,232,223,.11);--hat:rgba(236,232,223,.34);--st:${m.dark};overflow:visible}`,
    `@media (prefers-color-scheme:light){svg{--ink:#2b2925;--mut:#6c685f;--trk:rgba(43,41,37,.10);--hat:rgba(43,41,37,.30);--st:${m.light}}}`,
    `@media (max-width:300px){svg{--g:calc(100% - 172px);--rb:calc(100% - 120px)}.l2,.l2h{display:none}.l1,.ic{transform:translateY(6.5px)}}`,
    `@media (max-width:210px){svg{--g:calc(100% - 108px);--rb:calc(100% - 56px)}.info{display:none}}`,
    `@media (max-width:150px){.gauge{display:none}}`,
    `text{font-family:${FONT};font-variant-numeric:tabular-nums}`,
    `.v{transform-box:view-box}.rb{transform:translateX(var(--rb))}`,
    `.trk{x:40px;width:var(--g)}`,
    e === undefined ? '' : `.ghost{x:40px;width:calc(var(--g) * ${fr(e)})}.tk{transform:translateX(${at(fr(e))})}`,
    `.fill{x:40px;width:calc(var(--g) * ${fr(p)})}`,
    isOver ? `.hot{x:${at(fr(e!))};width:calc(var(--g) * ${fr(p - e!)})}` : '',
    isFlash ? `.flash{x:${at(fr(from!))};width:calc(var(--g) * ${fr(p - from!)})}` : '',
    `.lbl{font-size:13px;font-weight:600;fill:var(--ink);letter-spacing:.02em;opacity:.82}`,
    `.dg text,.d{font-size:19px;font-weight:600;fill:var(--st);text-anchor:middle}`,
    `.u{font-size:11px;font-weight:600;fill:var(--st)}`,
    `.l1{font-size:11.5px;font-weight:500;fill:var(--ink);opacity:.85}`,
    `.ic{fill:none;stroke:var(--ink);stroke-width:1.3;stroke-linecap:round;opacity:.6}`,
    `.l2,.l2h{font-size:10.5px;fill:var(--mut);transition:opacity .18s}`,
    `.warn{fill:var(--st);font-weight:600}`,
    `.l2h,.pace{opacity:0}`,
    `.pace{font-size:9.5px;fill:var(--mut);transition:opacity .18s}`,
    `.ghost{opacity:.75;transition:opacity .18s}`,
    `svg:hover .l2{opacity:0}svg:hover .l2h,svg:hover .pace,svg:hover .ghost{opacity:1}`,
    m.isStale || m.isUnknown ? `.dg text,.d,.u{fill:var(--mut)}.fill{fill:var(--mut)}` : '',
    from === undefined ? '' : [
      `.fill{animation:grow .9s ${EASE} both}@keyframes grow{from{width:calc(var(--g) * ${fr(from)})}}`,
      isOver ? `.hot{animation:hot .9s ${EASE} both}@keyframes hot{from{width:calc(var(--g) * ${fr(Math.max(0, from - e!))})}}` : '',
      isFlash ? `.flash{animation:flash 1.3s ease-out .55s both}@keyframes flash{0%{opacity:0}25%{opacity:.6}100%{opacity:0}}` : '',
    ].join(''),
    m.isShining ? `.shine{transform:translateX(-60px);animation:shine 3.2s ease-in-out 1s infinite}@keyframes shine{0%{transform:translateX(12px)}60%,100%{transform:translateX(${at(fr(p))})}}` : '',
    value.css,
    `@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`,
  ].join('')
  const icon = `<path class="ic" d="M5.6 6.2a3.6 3.6 0 1 0 1.2 2.9"/><path class="ic" d="M6.9 4.3l-1.2 1.9 2.2.4"/>`
  // Without a reset line, the second line takes the middle.
  const x2 = m.reset === '' ? 58 : 70
  const y2 = m.reset === '' ? 21.5 : 28
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="${H}">`,
    `<title>${esc(m.title)}</title>`,
    `<style>${css}</style>`,
    `<defs>`,
    `<pattern id="hat" patternUnits="userSpaceOnUse" width="4" height="4" patternTransform="rotate(45)"><rect width="1.3" height="4" fill="var(--hat)"/></pattern>`,
    `<pattern id="hot" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)"><rect width="2.6" height="6" fill="rgba(0,0,0,.32)"/></pattern>`,
    `<clipPath id="clip"><rect class="trk" y="15" height="6" rx="3"/></clipPath>`,
    m.isShining ? `<clipPath id="used"><rect class="fill" y="15" height="6"/></clipPath><linearGradient id="sg"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` : '',
    `<clipPath id="num"><rect x="0" y="6" width="54" height="22"/></clipPath>`,
    `</defs>`,
    `<text class="lbl" x="0" y="22">${esc(m.name)}</text>`,
    `<g class="gauge">`,
    `<g clip-path="url(#clip)">`,
    `<rect class="trk" y="15" height="6" fill="var(--trk)"/>`,
    e === undefined ? '' : `<rect class="ghost" y="15" height="6" fill="url(#hat)"/>`,
    `<rect class="fill" y="15" height="6" fill="var(--st)"/>`,
    isOver ? `<rect class="hot" y="15" height="6" fill="url(#hot)"/>` : '',
    // The clip wraps the moving light: on the light itself it would move with it.
    m.isShining ? `<g clip-path="url(#used)"><rect class="shine" y="15" width="28" height="6" fill="url(#sg)"/></g>` : '',
    isFlash ? `<rect class="flash" y="15" height="6" fill="#fff" opacity="0"/>` : '',
    `</g>`,
    e === undefined ? '' : `<g class="v tk"><rect x="-1" y="10" width="2" height="16" rx="1" fill="var(--ink)" stroke="rgba(0,0,0,.35)" stroke-width=".6" paint-order="stroke"/><text class="pace" y="8" text-anchor="${anchor}">${esc(m.paceText)}</text></g>`,
    `</g>`,
    `<g class="v rb">`,
    value.svg,
    m.isUnknown ? '' : `<text class="u" x="45.5" y="${BASE}">%</text>`,
    `<g class="info">`,
    m.reset === '' ? '' : `<g transform="translate(58 4.5)">${icon}</g><text class="l1" x="70" y="15">${esc(m.reset)}</text>`,
    `<text class="l2${m.isWarning ? ' warn' : ''}" x="${x2}" y="${y2}">${esc(m.note)}</text>`,
    `<text class="l2h" x="${x2}" y="${y2}">${esc(m.hover)}</text>`,
    `</g>`,
    `</g>`,
    `</svg>`,
  ].join('')
}
