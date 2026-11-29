import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionRateLimit } from 'claude-code'

import type { Limit, Usage } from '../types'
import { H, ROLL, meter, view } from './meter'

// Change the tag when Usage's fields change: it declines what an earlier version stored.
const usage = atom({ plugin: 'barre-usage', key: 'usage' } as const, null, {
  shape: 'usage-2',
})
const MINUTE = 60_000
// How often the bar asks for fresh figures: once a minute left it up to two minutes behind claude.ai's usage page.
const TICK = 20_000
// After a response the server has counted it within a few seconds: the bar asks again then, not at the next tick.
const AFTER_RESPONSE = 4_000
// The server's limit is tight and shared with Claude Code's own reads: asking every 20 s from each conversation,
// and after every response, got all of them refused for 5 min. Together they ask it once every 50 s at most
// (a conversation's third tick), and one refusal pauses them all.
const GAP = 50_000
const ASKED_KEY = 'server'
type Asked = { at: number; pauseUntil?: number }
// A subscription's two windows, in the bar's order.
const KINDS = ['five_hour', 'seven_day']
// The account's live figures, the ones claude.ai's usage page shows. The session's own only say what its last
// response said: an idle conversation kept showing 40 % while the account was at 44 %.
const SERVER = 'https://api.anthropic.com/api/oauth/usage'
// Wider than any band: the desktop caps the frame at its box, and the drawing follows the frame's width.
const WIDE = 1500

// The tick timer, cancelled when session.start runs again so only one ever runs.
let minute: { cancel: () => void } | undefined
// The server is not asked before then: the login has no subscription (refusals are paused for all, in the store).
let pauseUntil = 0
// The figures this conversation's own last response gave, and since when: what is left when the server is not.
let measured: { limits: readonly SessionRateLimit[]; at: number } | undefined

// The server says 13:59:59.715682: the minute it means.
const toMinute = (iso: string) => {
  const t = Date.parse(iso.replace(/(\.\d{3})\d+/, '$1'))
  return Number.isNaN(t) ? undefined : new Date(Math.round(t / MINUTE) * MINUTE).toISOString()
}

// What a new figure rolls from: the one shown (a first figure, from zero), or, while a roll still runs, where it started.
const rolled = (had: Limit | undefined, percent: number, now: number): Partial<Limit> => {
  if (had === undefined || had.isUnknown) return { was: 0, changedAt: now }
  const isRolling = had.changedAt !== undefined && had.was !== undefined && now - had.changedAt < ROLL
  if (Math.round(had.percentUsed) === Math.round(percent)) return isRolling ? { was: had.was!, changedAt: had.changedAt! } : {}
  return { was: isRolling ? had.was! : had.percentUsed, changedAt: now }
}

type Reading = SessionRateLimit & { at?: number }

// A figure whose window has reset says 0 %, as of the reset.
const current = <T extends Reading>(r: T, now: number): T | Reading => {
  const reset = r.resetsAt === undefined ? NaN : Date.parse(r.resetsAt)
  return reset <= now ? { kind: r.kind, percentUsed: 0, at: reset } : r
}

// Each window keeps the freshest figure any reading gave it (`at`, or the reading's own time), so an idle
// conversation can no longer put back an old figure. A window whose reset passed starts over at 0 %; one never
// read says so. onlyMissing: fill the gaps and leave the figures already shown as they are.
const merge = (prev: Usage | null, list: readonly Reading[], at: number, now: number, onlyMissing = false): Usage => {
  const known = new Map<string, Limit>()
  for (const l of prev?.limits ?? []) {
    const c = current(l, now)
    known.set(l.kind, c === l ? l : { ...c, ...rolled(l, 0, now) })
  }
  for (const reading of list) {
    const r = current(reading, now)
    const had = known.get(r.kind)
    const when = r.at ?? at
    if (had && !had.isUnknown && (onlyMissing || (had.at ?? 0) > when)) continue
    const resetsAt = r.resetsAt === undefined ? undefined : toMinute(r.resetsAt)
    // Within one window usage only grows: a source that lags (the server behind a response, another conversation's
    // old figures) put the bar back from 16 % to 15 % right after a response.
    // A drop of more than 5 points is not lag but a reset that kept the same reset time (a usage reset bought on
    // claude.ai): the bar stayed at 68 % while the server said 4 %.
    const isSameWindow =
      r === reading && had !== undefined && !had.isUnknown && had.percentUsed - r.percentUsed <= 5 &&
      (resetsAt === undefined || had.resetsAt === undefined || Math.abs(Date.parse(resetsAt) - Date.parse(had.resetsAt)) < 30 * MINUTE)
    const percentUsed = isSameWindow ? Math.max(had.percentUsed, r.percentUsed) : r.percentUsed
    known.set(r.kind, {
      kind: r.kind,
      percentUsed,
      at: when,
      ...(resetsAt === undefined ? {} : { resetsAt }),
      ...rolled(had, percentUsed, now),
    })
  }
  for (const kind of KINDS) if (!known.has(kind)) known.set(kind, { kind, percentUsed: 0, isUnknown: true })
  return {
    limits: [...KINDS.flatMap(k => known.get(k) ?? []), ...[...known.values()].filter(l => !KINDS.includes(l.kind))],
    ...(prev?.fetchedAt === undefined ? {} : { fetchedAt: prev.fetchedAt }),
  }
}

// The figures a stored Usage holds, as readings with their own time.
const readings = (u: Usage | null | undefined): Reading[] => (u?.limits ?? []).filter(l => !l.isUnknown)

// The account's figures from the server, or undefined when it cannot be asked: a login without a subscription
// (an API key, another provider), offline, or refused. The credential stays with the engine.
const fromServer = async ($: EngineInterface, now: number): Promise<Reading[] | undefined> => {
  const asked = (await $.store.get(ASKED_KEY)) as Asked | undefined
  if (now < pauseUntil || now < (asked?.pauseUntil ?? 0) || (asked !== undefined && now - asked.at < GAP)) return undefined
  await $.store.set(ASKED_KEY, { at: now })
  const wait = async (ms: number) => {
    await $.store.set(ASKED_KEY, { at: now, pauseUntil: now + ms })
    return undefined
  }
  try {
    const auth = await $.session.authorize()
    if (auth?.kind !== 'bearer') {
      pauseUntil = Infinity
      return undefined
    }
    const r = await $.http.fetch(SERVER, { auth: auth.handle, headers: { 'anthropic-beta': 'oauth-2025-04-20' } })
    // Asked to wait (429): what it says, five minutes at least; any other refusal, two.
    if (!r.ok) return wait(r.status === 429 ? Math.max(Number(r.headers['retry-after']) * 1000 || 0, 5 * MINUTE) : 2 * MINUTE)
    const body = JSON.parse(r.text) as Record<string, { utilization?: unknown; resets_at?: unknown } | null | undefined>
    return KINDS.flatMap(kind => {
      const w = body[kind]
      if (typeof w?.utilization !== 'number') return []
      return [typeof w.resets_at === 'string' ? { kind, percentUsed: w.utilization, resetsAt: w.resets_at } : { kind, percentUsed: w.utilization }]
    })
  } catch {
    return wait(2 * MINUTE)
  }
}

// The limits are the account's, not the conversation's: the store holds the freshest figures any conversation had,
// so a new one shows them before its first response, and an open one takes what another just read.
const STORE_KEY = 'usage'

// The freshest figures there are: what any conversation stored (the server's, or a response's), the server's
// if no conversation asked it in the last 50 s, else this conversation's own last response, counted new only once
// its figures change.
const refresh = async ($: EngineInterface) => {
  const now = await $.clock.now()
  const kept = ((await $.store.get(STORE_KEY)) as Usage | undefined) ?? null
  const server = await fromServer($, now)
  if (!server) {
    const own = (await $.session.usage()).rateLimits
    if (own.length > 0 && JSON.stringify(own) !== JSON.stringify(measured?.limits)) measured = { limits: own, at: now }
  }
  await update($, usage, prev => {
    let u = merge(prev, readings(kept), 0, now)
    if (server) u = { ...merge(u, server, now, now), fetchedAt: now }
    else if (measured) u = merge(u, measured.limits, measured.at, now)
    const fetchedAt = Math.max(u.fetchedAt ?? 0, kept?.fetchedAt ?? 0)
    return fetchedAt > 0 ? { ...u, fetchedAt } : u
  })
  await $.store.set(STORE_KEY, await read($, usage))
  $.ui.invalidate('ui.render')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const now = await $.clock.now()
    const kept = ((await $.store.get(STORE_KEY)) as Usage | undefined) ?? null
    // Of unknown age (a reload keeps the last response's): they only fill gaps, and count as new once they change.
    const own = (await $.session.usage()).rateLimits
    measured = { limits: own, at: 0 }
    pauseUntil = 0
    // A conversation that opens shows the last figures at once, its gauges rising from zero, then the server's.
    await update($, usage, prev => {
      const u = merge(merge(prev, readings(kept), 0, now), own, 0, now, true)
      return { ...u, limits: u.limits.map(l => (l.isUnknown ? l : { ...l, was: 0, changedAt: now })) }
    })
    minute?.cancel()
    $.clock.after(10, () => void refresh($))
    // Every 20 s: the freshest figures, and a redraw so the pace tick, the colors and the times follow the clock.
    minute = $.clock.every(TICK, () => void refresh($))
    return next(e)
  })

  // A response's figures are the account's as of now, at no cost to the server's limit: the bar shows them at
  // once and the other conversations take them at their next tick. The server is asked a few seconds later for the
  // figures with the response counted, unless a conversation asked it in the last 50 s.
  on('session.measure', async ($, e, next) => {
    const now = await $.clock.now()
    if (e.rateLimits.length > 0) {
      measured = { limits: e.rateLimits, at: now }
      await update($, usage, prev => merge(prev, e.rateLimits, now, now))
      await $.store.set(STORE_KEY, await read($, usage))
      $.clock.after(AFTER_RESPONSE, () => void refresh($))
    }
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const u = await read($, usage)
    if (e.props.hasSurvey || u === null) return next(e)

    const { Box, Text, Svg } = $.ui.resolve(e) as ReturnType<typeof $.ui.resolve> & {
      Svg?: (props: {
        source: string
        alt: string
        width?: number
        height?: number
        isInteractive?: boolean
      }) => JSX.Element
    }
    const now = await $.clock.now()
    // A phone may draw the SVG as a still image: it gets the figures without a roll.
    const isAnimated = e.surface === 'desktop' || e.surface === 'vscode'
    const meters = u.limits.map(l => view(l, now, isAnimated))

    // Each meter is one drawing that grows equally from width 0 and takes half the bar.
    return (
      <Box flexDirection="row" alignItems="center" columnGap="lg" paddingX={1}>
        {meters.map(m =>
          // The terminal's table answers an Svg that draws nothing: it gets the figures as text.
          Svg && e.surface !== 'terminal' ? (
            <Box key={m.name} flexGrow={1} width={0}>
              <Svg source={meter(m)} alt={m.title.replaceAll('\n', ', ')} width={WIDE} height={H} isInteractive />
            </Box>
          ) : (
            <Box key={m.name} flexDirection="row" gap="xs">
              <Text bold>{m.name}</Text>
              <Text color={m.isUnknown ? undefined : m.dark} dimColor={m.isUnknown || m.isStale}>
                {m.isUnknown ? '—' : `${Math.round(m.percent)} %`}
              </Text>
              {m.reset !== '' && <Text dimColor>{m.reset}</Text>}
              {m.isWarning && <Text color={m.dark}>{m.note}</Text>}
            </Box>
          ),
        )}
      </Box>
    )
  })
}
