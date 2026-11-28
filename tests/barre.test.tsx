import { expect, mock, test } from 'claude-code/testing'

import { LANGUAGE, meter, paceColor, view } from '../hooks/meter'

// These checks read the French words, whatever the PC's language; the English ones have their own test.
LANGUAGE.current = 'fr'

const BAND = {
  plugin: 'barre-usage',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 120,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

const HOUR = 3600_000
const DAY = 24 * HOUR
// A Friday evening, 19h25 in Paris.
const T = Date.UTC(2026, 9, 30, 18, 25)
const iso = (t: number) => new Date(t).toISOString()
const CONTEXT = { tokens: 0, window: 200000, percent: 0 }
const own = (rateLimits: any[]) => ({ value: { startedAt: 0, context: CONTEXT, rateLimits } })

const start = async ($: any, on: any, weekUsed: number) => {
  mock.store(on)
  const clock = mock.clock(on, { now: T })
  on('session.usage', () =>
    own([
      { kind: 'five_hour', percentUsed: 23.5 },
      // Half the week gone: an even pace is 50 %.
      { kind: 'seven_day', percentUsed: weekUsed, resetsAt: iso(T + 3.5 * DAY) },
    ]),
  )
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  return clock
}

// The server as the engine reaches it: the session's credential, then /api/oauth/usage.
const server = (on: any, answer: () => { status?: number; body?: string; headers?: Record<string, string> }) => {
  const asked: any[] = []
  on('session.authorize', () => ({ value: { handle: 'h1', kind: 'bearer' } }))
  on('http.fetch', (_: any, e: any) => {
    asked.push(e)
    const a = answer()
    const status = a.status ?? 200
    return { value: { status, ok: status < 300, headers: a.headers ?? {}, text: a.body ?? '' } }
  })
  return asked
}
// Its answer, resets to the microsecond as it gives them.
const answer = (five: number, week: number) =>
  JSON.stringify({
    five_hour: { utilization: five, resets_at: '2026-10-30T18:29:59.715661+00:00' },
    seven_day: { utilization: week, resets_at: '2026-11-05T13:59:59.715682+00:00' },
    seven_day_opus: null,
  })

// The store as the engine keeps it, readable by the test.
const memory = (on: any, entries: Record<string, unknown> = {}) => {
  const kept = new Map(Object.entries(entries))
  on('store.get', (_: any, e: any) => ({ value: kept.get(e.key) }))
  on('store.set', (_: any, e: any) => {
    kept.set(e.key, JSON.parse(JSON.stringify(e.value)))
    return { value: undefined }
  })
  return kept
}

const texts = async ($: any) => {
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const all = (await ui.findAll({ type: 'Text' })).map((t: any) => t.text)
  await ui.unmount()
  return all
}
const drawings = async ($: any) => {
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const all = (await ui.findAll({ type: 'Svg' })).map((s: any) => s.props)
  await ui.unmount()
  return all
}

test('la barre montre les deux limites : dessinées sur le bureau, en texte dans le terminal', async ($, on) => {
  await start($, on, 91)

  const words = await texts($)
  expect(words).toEqual(expect.arrayContaining(['5h', '24 %', 'Week', '91 %']))
  expect(words.some((t: string) => /Contexte|reset/.test(t))).toBe(false)

  const [five, week] = await drawings($)
  expect(five.alt).toContain('5h : 24 % utilisés')
  expect(week.alt).toContain('Week : 91 % utilisés')
  // Drawn in a frame that animates and answers the pointer, in the dashboard's DIN face.
  expect(five.isInteractive && week.isInteractive).toBe(true)
  expect(week.source).toContain('Bahnschrift')
  expect(week.source).toMatch(/^<svg[^>]*><title>Week : 91 % utilisés\nRythme régulier : 50 %/)
})

test('la barre parle anglais sur un PC qui n’est pas en français, et français sinon', async () => {
  const now = Date.parse('2026-11-26T14:00:00')
  const five = { kind: 'five_hour', percentUsed: 54, resetsAt: new Date(now + 2.5 * 3_600_000).toISOString(), at: now }
  const week = { kind: 'seven_day', percentUsed: 30, resetsAt: new Date(now + 4 * 86_400_000).toISOString(), at: now - 7 * 60_000 }
  const en = view(five, now, false, 'en')
  expect(en.note).toBe('empty 16:10')
  expect(en.reset).toBe('16:30')
  expect(en.title).toBe('5h: 54% used\nEven pace: 50% (share of the time gone)\nAt this pace: empty 16:10, before the reset\nResets: 16:30, in 2 h 30\nRead at 14:00')
  expect(meter(en)).toContain('>pace 50%</text>')
  const old = view(week, now, false, 'en')
  expect(old.note).toBe('read 7 min ago')
  expect(old.reset).toBe('Mon 14:00')
  expect(view({ kind: 'seven_day', percentUsed: 30, resetsAt: week.resetsAt, at: now }, now, false, 'en').note).toBe('in 4 d 0 h')
  expect(view({ kind: 'five_hour', percentUsed: 0, isUnknown: true }, now, false, 'en').title).toBe('5h: not read yet')
  // The same figures in French.
  const fr = view(five, now, false, 'fr')
  expect([fr.note, fr.reset, meter(fr).includes('>rythme 50 %</text>')]).toEqual(['à sec 16h10', '16h30', true])
  expect(view(week, now, false, 'fr').reset).toBe('Lun. 14h')
})

test('la règle des couleurs : vert sous le trait, jaune dessus, orange, rouge puis rouge sombre au-delà', async () => {
  expect(paceColor(20, 50)).toBe('#43c47e')
  expect(paceColor(45, 50)).toBe('#43c47e')
  expect(paceColor(50, 50)).toBe('#e8b23f')
  expect(paceColor(54, 50)).toBe('#f0863a')
  expect(paceColor(58, 50)).toBe('#e8453c')
  expect(paceColor(65, 50)).toBe('#a81c24')
  expect(paceColor(90, 50)).toBe('#a81c24')
  // Full is dark red whatever the pace.
  expect(paceColor(100, 99)).toBe('#a81c24')
})

// Under the tick green, on it yellow, 3 points past it orange, 5 or more past it red; past it, the excess is striped.
for (const used of [20, 50, 53, 91]) {
  test(`semaine à ${used} % à mi-semaine : la couleur du rythme, rayée au-delà du trait`, async ($, on) => {
    await start($, on, used)
    const week = (await drawings($))[1]!.source as string
    expect(week).toContain(`--st:${paceColor(used, 50)}`)
    expect(week).toContain(`--st:${paceColor(used, 50, 'light')}`)
    expect(week.includes('class="hot"')).toBe(used > 50)
  })
}

test('toutes les 20 s, sans serveur, la barre reprend la dernière réponse de la conversation', async ($, on) => {
  mock.store(on)
  const clock = mock.clock(on, { now: T })
  let used = 20
  on('session.usage', () => own([{ kind: 'five_hour', percentUsed: used }]))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(10)

  used = 35
  await clock.advance(19_000)
  expect(await texts($)).toContain('20 %')
  await clock.advance(1_000)
  expect(await texts($)).toContain('35 %')
})

test('les chiffres viennent du serveur : même inactive, la conversation montre les vrais', async ($, on) => {
  const kept = memory(on)
  const clock = mock.clock(on, { now: T })
  // This conversation's last response was long ago: 40 %.
  on('session.usage', () => own([{ kind: 'seven_day', percentUsed: 40, resetsAt: '2026-11-05T14:00:00.000Z' }]))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  let week = 44
  const asked = server(on, () => ({ body: answer(28, week) }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await clock.advance(10)
  expect(await texts($)).toEqual(expect.arrayContaining(['28 %', '44 %']))
  expect(asked[0].url).toBe('https://api.anthropic.com/api/oauth/usage')
  expect(asked[0].init.auth).toBe('h1')
  expect(asked[0].init.headers['anthropic-beta']).toBe('oauth-2025-04-20')

  week = 46
  await clock.advance(60_000)
  expect(await texts($)).toContain('46 %')
  // 13:59:59.715682 is 14:00; the store keeps the figures and when the server gave them, for the other conversations.
  const stored = kept.get('usage') as any
  expect(stored.limits[1].resetsAt).toBe('2026-11-05T14:00:00.000Z')
  expect(stored.limits[1].percentUsed).toBe(46)
  // Read on the minute the conversation opened.
  expect(stored.fetchedAt).toBe(T + 60_000)
})

test('une conversation prend les chiffres qu’une autre vient de lire au serveur, sans redemander', async ($, on) => {
  mock.store(on, {
    usage: {
      limits: [
        { kind: 'five_hour', percentUsed: 30, resetsAt: iso(T + HOUR), at: T - 10_000 },
        { kind: 'seven_day', percentUsed: 45, resetsAt: iso(T + 5 * DAY), at: T - 10_000 },
      ],
      fetchedAt: T - 10_000,
    },
    server: { at: T - 10_000 },
  })
  const clock = mock.clock(on, { now: T })
  on('session.usage', () => own([]))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  const asked = server(on, () => ({ body: answer(31, 47) }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await clock.advance(10)
  await clock.advance(20_000)
  expect(asked.length).toBe(0)
  expect(await texts($)).toEqual(expect.arrayContaining(['30 %', '45 %']))

  // 40 s on, nobody has asked for 50 s: this one does.
  await clock.advance(20_000)
  expect(asked.length).toBe(1)
  expect(await texts($)).toEqual(expect.arrayContaining(['31 %', '47 %']))
})

test('une conversation inactive ne remet plus son vieux chiffre, ni chez elle ni chez les autres', async ($, on) => {
  const stored = memory(on, {
    usage: { limits: [{ kind: 'seven_day', percentUsed: 44, resetsAt: '2026-11-05T14:00:00.000Z', at: T - 30_000 }], fetchedAt: T - 30_000 },
  })
  const clock = mock.clock(on, { now: T })
  // Its own last response said 40 %, and no server to ask.
  on('session.usage', () => own([{ kind: 'seven_day', percentUsed: 40, resetsAt: '2026-11-05T14:00:00.000Z' }]))
  on('session.authorize', () => ({ value: null }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await clock.advance(10)
  expect(await texts($)).toContain('44 %')
  await clock.advance(60_000)
  await clock.advance(60_000)
  expect(await texts($)).toContain('44 %')
  expect(await texts($)).not.toContain('40 %')
  const kept = stored.get('usage') as any
  expect(kept.limits.find((l: any) => l.kind === 'seven_day').percentUsed).toBe(44)
})

test('le serveur qui demande d’attendre n’est pas redemandé avant l’heure', async ($, on) => {
  mock.store(on)
  const clock = mock.clock(on, { now: T })
  on('session.usage', () => own([{ kind: 'seven_day', percentUsed: 40, resetsAt: '2026-11-05T14:00:00.000Z' }]))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  const asked = server(on, () => ({ status: 429, headers: { 'retry-after': '600' } }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await clock.advance(10)
  expect(asked.length).toBe(1)
  // Meanwhile the conversation's own figure stands. Asked to wait 600 s: the minute after that, not before.
  expect(await texts($)).toContain('40 %')
  for (let i = 0; i < 10; i++) await clock.advance(60_000)
  expect(asked.length).toBe(1)
  await clock.advance(60_000)
  expect(asked.length).toBe(2)
})

test('un chiffre qui change roule depuis l’ancien, une seule fois ; à l’ouverture les jauges montent de zéro', async ($, on) => {
  mock.store(on)
  const clock = mock.clock(on, { now: T })
  on('session.usage', () => own([]))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  let week = 44
  server(on, () => ({ body: answer(28, week) }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await clock.advance(10)
  expect((await drawings($))[1]!.source).toContain('@keyframes grow{from{width:calc(var(--g) * 0.0000)}}')
  await clock.advance(5_000)
  expect((await drawings($))[1]!.source).not.toContain('@keyframes grow')

  week = 46
  await clock.advance(55_000)
  const rolling = (await drawings($))[1]!.source as string
  expect(rolling).toContain('@keyframes grow{from{width:calc(var(--g) * 0.4400)}}')
  expect(rolling).toContain('class="flash"')
  // A light sweeps the used part on a computer, clipped to it.
  expect(rolling).toContain('@keyframes shine{0%{transform:translateX(12px)}60%,100%{transform:translateX(calc(40px + var(--g) * 0.4600))}}')
  expect(rolling).toContain('<g clip-path="url(#used)"><rect class="shine"')
  // The terminal draws no roll, a phone gets the end state.
  const phone = await $.ui.mount({ ...BAND, surface: 'mobile' })
  expect(String((await phone.findAll({ type: 'Svg' }))[1]?.props.source)).not.toContain('@keyframes')
  await phone.unmount()
})

test('une conversation neuve montre la barre tout de suite, même sans aucun chiffre', async ($, on) => {
  mock.store(on)
  mock.clock(on, { now: T })
  on('session.usage', () => own([]))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const alts = (await ui.findAll({ type: 'Svg' })).map((s: any) => s.props.alt)
  expect(alts).toEqual(['5h : pas encore lu', 'Week : pas encore lu'])
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

test('une conversation neuve reprend les derniers chiffres connus, et 0 % après leur reset', async ($, on) => {
  mock.store(on, {
    usage: {
      limits: [
        { kind: 'five_hour', percentUsed: 42, resetsAt: iso(T + 2 * HOUR) },
        { kind: 'seven_day', percentUsed: 30, resetsAt: iso(T - 1000) },
      ],
    },
  })
  mock.clock(on, { now: T })
  on('session.usage', () => own([]))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await texts($)).toEqual(expect.arrayContaining(['42 %', '0 %']))
})

test('la 5h ne disparaît plus quand une réponse ne la donne pas, et repart à 0 % après son reset', async ($, on) => {
  mock.store(on)
  const clock = mock.clock(on, { now: T })
  const week = { kind: 'seven_day', percentUsed: 17, resetsAt: iso(T + 3 * DAY) }
  let limits: any[] = [{ kind: 'five_hour', percentUsed: 69, resetsAt: iso(T + 2 * HOUR) }, week]
  on('session.usage', () => own(limits))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  // The last response gave only the week: the 5h keeps its figure, its window has not reset.
  limits = [week]
  await clock.advance(60_000)
  expect(await texts($)).toEqual(expect.arrayContaining(['5h', '69 %', 'Week', '17 %']))

  // Its reset passed and still nothing on it: it starts over at 0 %.
  limits = [{ kind: 'five_hour', percentUsed: 69, resetsAt: iso(clock.now() - 60_000) }, week]
  await clock.advance(60_000)
  limits = [week]
  await clock.advance(60_000)
  expect(await texts($)).toEqual(expect.arrayContaining(['5h', '0 %', 'Week', '17 %']))
})

test('une 5h jamais relevée s’affiche en tiret, et une réponse la remplit tout de suite avec les autres', async ($, on) => {
  mock.store(on)
  mock.clock(on, { now: T })
  on('session.usage', () => own([{ kind: 'seven_day', percentUsed: 17 }]))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.measure', (_: any, e: any) => ({ changed: e.changed, cwd: '/' }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  expect(await texts($)).toEqual(expect.arrayContaining(['5h', '—']))

  // A response that gives it fills the gap at once, and the week's figure with it.
  await $.session.measure({
    context: CONTEXT,
    rateLimits: [{ kind: 'five_hour', percentUsed: 12 }, { kind: 'seven_day', percentUsed: 18 }],
    changed: ['rateLimits'],
  } as never)
  expect(await texts($)).toEqual(expect.arrayContaining(['12 %', '18 %']))
})

test('une réponse montre ses chiffres tout de suite, aux autres aussi ; le serveur pas plus d’une fois par 50 s', async ($, on) => {
  const kept = memory(on)
  const clock = mock.clock(on, { now: T })
  on('session.usage', () => own([]))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.measure', (_: any, e: any) => ({ changed: e.changed, cwd: '/' }))
  let five = 5
  const asked = server(on, () => ({ body: answer(five, 57) }))
  const respond = (percent: number) =>
    $.session.measure({
      context: CONTEXT,
      rateLimits: [{ kind: 'five_hour', percentUsed: percent }, { kind: 'seven_day', percentUsed: 57 }],
      changed: ['rateLimits'],
    } as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(10)
  expect(await texts($)).toEqual(expect.arrayContaining(['5 %', '57 %']))

  await clock.advance(5_000)
  await respond(6)
  expect(await texts($)).toContain('6 %')
  expect((kept.get('usage') as any).limits[0].percentUsed).toBe(6)
  // The server was asked 5 s ago: not again 4 s after the response, nor at the next two ticks, but 60 s in.
  five = 7
  await clock.advance(4_000)
  await clock.advance(36_000)
  expect(asked.length).toBe(1)
  await clock.advance(15_000)
  expect(asked.length).toBe(2)
  expect(await texts($)).toContain('7 %')

  // A response once 50 s have passed: the server is asked 4 s after it, without waiting for the tick.
  five = 8
  await clock.advance(50_000)
  await respond(7)
  await clock.advance(4_000)
  expect(asked.length).toBe(3)
  expect(await texts($)).toContain('8 %')
})

test('après une réponse, un serveur en retard ne fait plus reculer le chiffre ; un reset, si', async ($, on) => {
  memory(on)
  const clock = mock.clock(on, { now: T })
  on('session.usage', () => own([]))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.measure', (_: any, e: any) => ({ changed: e.changed, cwd: '/' }))
  let body = answer(15, 59)
  server(on, () => ({ body }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(10)

  await clock.advance(50_000)
  await $.session.measure({
    context: CONTEXT,
    rateLimits: [{ kind: 'five_hour', percentUsed: 16 }, { kind: 'seven_day', percentUsed: 60 }],
    changed: ['rateLimits'],
  } as never)
  // The server, read 4 s later, still says 15 % / 59 %.
  await clock.advance(4_000)
  expect(await texts($)).toEqual(expect.arrayContaining(['16 %', '60 %']))
  expect(await texts($)).not.toContain('15 %')

  // Past its reset the 5h starts over from what the server says for the new window.
  body = JSON.stringify({ five_hour: { utilization: 2, resets_at: iso(T + 5 * HOUR) }, seven_day: { utilization: 60, resets_at: '2026-11-05T14:00:00Z' } })
  await clock.advance(10 * 60_000)
  expect(await texts($)).toContain('2 %')
})

test('un refus du serveur met en pause toutes les conversations', async ($, on) => {
  // Another conversation was refused 10 s ago and told to wait 3 min.
  const kept = memory(on, { server: { at: T - 10_000, pauseUntil: T + 180_000 } })
  const clock = mock.clock(on, { now: T })
  on('session.usage', () => own([]))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  let status = 200
  const asked = server(on, () => ({ status, body: answer(5, 57) }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await clock.advance(10)
  for (let i = 0; i < 8; i++) await clock.advance(20_000)
  expect(asked.length).toBe(0)
  await clock.advance(20_000)
  expect(asked.length).toBe(1)

  // Refused in turn, with no time given: five minutes for all of them.
  status = 429
  await clock.advance(60_000)
  expect(asked.length).toBe(2)
  expect((kept.get('server') as any).pauseUntil).toBe(T + 240_000 + 300_000)
})

test('à ce rythme : la semaine dit quand elle sera à sec, sinon le temps avant la remise à zéro', async () => {
  // 28 h 30 of the week gone.
  const resetsAt = iso(T + 7 * DAY - 28.5 * HOUR)
  const hot = view({ kind: 'seven_day', percentUsed: 46, resetsAt, at: T }, T, true)
  expect(hot.isWarning).toBe(true)
  expect(hot.note).toMatch(/^à sec (Lun|Mar|Mer|Jeu|Ven|Sam|Dim)\. \d{1,2}h$/)
  expect(hot.title).toContain('avant la remise à zéro')

  const calm = view({ kind: 'seven_day', percentUsed: 9, resetsAt, at: T }, T, true)
  expect(calm.isWarning).toBe(false)
  expect(calm.note).toBe('dans 5 j 19 h')

  // Too early in the window to call a pace: no runout.
  expect(view({ kind: 'five_hour', percentUsed: 30, resetsAt: iso(T + 4.8 * HOUR), at: T }, T, true).isWarning).toBe(false)
  expect(view({ kind: 'five_hour', percentUsed: 100, resetsAt: iso(T + HOUR), at: T }, T, true).note).toBe('limite atteinte')
})

test('le rouleau ne joue que dans les 2,5 s qui suivent un changement, et pas sur un téléphone', async () => {
  const l = { kind: 'seven_day', percentUsed: 46, resetsAt: iso(T + 5 * DAY), at: T, was: 40 }
  expect(view({ ...l, changedAt: T - 100 }, T, true).from).toBe(40)
  expect(view({ ...l, changedAt: T - 3000 }, T, true).from).toBeUndefined()
  expect(view({ ...l, changedAt: T - 100 }, T, false).from).toBeUndefined()
})

test('un relevé vieux de plus de 3 minutes se voit : chiffre grisé et son âge', async () => {
  const old = view({ kind: 'seven_day', percentUsed: 9, resetsAt: iso(T + 5 * DAY), at: T - 7 * 60_000 }, T, true)
  expect(old.isStale).toBe(true)
  expect(old.note).toBe('lu il y a 7 min')
})
