/* Rhythm, without the page. A line of typing is {hold: [seconds], flight: [seconds]}, one entry per
   key. Flight is key down to next key down. NaN means "not measured" (a typo was in the way). */
'use strict'

const LINES_TO_LEARN = 5
const SENTENCES = [
  'this is definitely me typing',
  'yes boss i wrote this myself',
  'trust me i am not an impostor',
  'nobody else types like i do',
]

const median = list => {
  const a = list.filter(v => !Number.isNaN(v)).sort((x, y) => x - y), n = a.length >> 1
  return a.length ? (a.length % 2 ? a[n] : (a[n - 1] + a[n]) / 2) : NaN
}
const mean = a => a.reduce((s, v) => s + v, 0) / a.length
const log = s => Math.log(Math.min(3, Math.max(.01, s)))

/* A profile is what the page remembers about someone, and all that a challenge link carries:
   for each key the usual hold and flight, and how much each one varies. All in log seconds. */
function learn(lines) {
  const out = { hold: [], flight: [], holdSpread: [], flightSpread: [] }
  for (const part of ['hold', 'flight']) {
    for (let i = 0; i < lines[0][part].length; i++) {
      const seen = lines.map(l => log(l[part][i])).filter(v => !Number.isNaN(v)), mid = median(seen)
      out[part].push(mid)
      out[part + 'Spread'].push(seen.length ? mean(seen.map(v => Math.abs(v - mid))) : 0)
    }
  }
  return out
}

const usualLine = p => ({ hold: p.hold.map(Math.exp), flight: p.flight.map(Math.exp) })

/* How far one line is from a profile: ten numbers per key. Same as features() in train/train.py. */
function compare(profile, line) {
  const parts = ['hold', 'flight'].map(part => {
    const d = line[part].map((v, i) => log(v) - profile[part][i])
    return { d, shift: median(d), spread: profile[part + 'Spread'] }
  })
  return line.hold.map((_, i) => {
    const row = Array(10).fill(0)
    parts.forEach(({ d, shift, spread }, k) => {
      if (Number.isNaN(d[i])) return
      const far = Math.abs(d[i]), farAtSameSpeed = Math.abs(d[i] - shift), unit = spread[i] + .08
      row[k] = far
      row[2 + k] = farAtSameSpeed
      row[4 + k] = Math.min(far / unit, 8) / 4
      row[6 + k] = Math.min(farAtSameSpeed / unit, 8) / 4
      row[8 + k] = spread[i] * 3
    })
    return row
  })
}

/* The judge: a small network looks at every key, the notes are averaged, and a second small
   network scores whether the same person typed both. Returns 0 to 1, and .5 or more is a pass.
   The score is squeezed towards the middle (SOFT) so that getting closer shows. It isn't a probability. */
const SOFT = 2.5
function judge(profile, line) {
  const layer = (x, w, b, relu = true) => b.map((bias, j) => {
    const v = x.reduce((s, xi, i) => s + xi * w[i][j], bias)
    return relu ? Math.max(0, v) : v
  })
  const [w1, b1, w2, b2, w3, b3, w4, b4] = JUDGE
  const notes = compare(profile, line).map(row => layer(layer(row, w1, b1), w2, b2))
  const pooled = notes[0].map((_, j) => mean(notes.map(n => n[j])))
  const [odds] = layer(layer(pooled, w3, b3), w4, b4, false)
  return 1 / (1 + Math.exp(-odds / SOFT))
}

/* One plain sentence on what gave the impostor away. */
function clue(profile, line, sentence, name) {
  const words = sentence.toUpperCase().split(' ')
  const wordAt = i => words[sentence.slice(0, i).split(' ').length - 1]
  const d = line.flight.map((v, i) => log(v) - profile.flight[i])
  const pace = median(d), hold = median(line.hold.map((v, i) => log(v) - profile.hold[i]))
  let worst = -1, size = .55
  d.forEach((v, i) => {
    const wait = Math.max(line.flight[i], Math.exp(profile.flight[i]))
    const s = Math.abs(v - pace) - profile.flightSpread[i]
    if (s > size && wait > .16) { size = s; worst = i }
  })
  if (Math.abs(pace) > .25) {
    const by = Math.round(100 * (Math.exp(Math.abs(pace)) - 1))
    return pace < 0 ? `Too fast. ${name} waits ${by}% longer between keys.` : `Too slow. You wait ${by}% longer between keys than ${name}.`
  }
  if (worst >= 0) {
    const longer = d[worst] > pace, a = sentence[worst].toUpperCase(), b = sentence[worst + 1].toUpperCase()
    const place = b === ' ' ? `after ${wordAt(worst)}` : a === ' ' ? `before ${wordAt(worst + 1)}` : `between ${a} and ${b} in ${wordAt(worst)}`
    if (longer) return `You paused ${place}. ${name} goes straight on.`
    return profile.flight[worst] > median(profile.flight) + .25 ? `${name} pauses ${place}. You rushed it.` : `You rushed ${place}. ${name} takes a little longer there.`
  }
  if (Math.abs(hold) > .2) return hold > 0 ? `You lean on the keys. ${name} lets go sooner.` : `You let go too soon. ${name} holds each key longer.`
  return 'Right speed. Now copy the small gaps inside each word.'
}

/* ---- The challenge link ---- */

const DEVICES = ['keyboard', 'phone', 'robot']
const PARTS = ['hold', 'flight', 'holdSpread', 'flightSpread']

function toLink({ name, sentence, device, profile }) {
  const n = sentence.length, bytes = [1, SENTENCES.indexOf(sentence), DEVICES.indexOf(device)]
  for (let i = 0; i < n; i++) {
    for (const part of PARTS) {
      const v = profile[part][i]
      bytes.push(Number.isNaN(v) ? 255 : Math.round(254 * Math.min(1, part.endsWith('Spread') ? v / 1.5 : (v - log(0)) / (log(9) - log(0)))))
    }
  }
  bytes.push(...new TextEncoder().encode(name))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromLink(text) {
  try {
    const bytes = Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
    const sentence = SENTENCES[bytes[1]], device = DEVICES[bytes[2]], n = sentence.length
    if (bytes[0] !== 1 || !device || bytes.length < 4 + 4 * n) return null
    const profile = { hold: [], flight: [], holdSpread: [], flightSpread: [] }
    for (let i = 0; i < 4 * n; i++) {
      const part = PARTS[i % 4], b = bytes[3 + i]
      profile[part].push(b === 255 ? NaN : part.endsWith('Spread') ? b / 254 * 1.5 : log(0) + b / 254 * (log(9) - log(0)))
    }
    if (profile.hold.some(Number.isNaN)) return null
    const name = cleanName(new TextDecoder().decode(bytes.slice(3 + 4 * n)))
    return name ? { name, sentence, device, profile } : null
  } catch { return null }
}

const cleanName = s => [...s.replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, 20).join('').trim()

/* ---- The typist: guesses how you would type something you never typed ---- */

const KEYS = {}
;['qwertyuiop', 'asdfghjkl', 'zxcvbnm'].forEach((row, y) => [...row].forEach((ch, x) => {
  KEYS[ch] = { x: x + y * .4, y, finger: Math.min(9, x < 4 ? x : x < 5 ? 3 : x < 7 ? 6 : x) }
}))
KEYS[' '] = { x: 5, y: 3, finger: 5 }

function step(a, b) {
  const p = KEYS[a] || KEYS[' '], q = KEYS[b] || KEYS[' ']
  const left = k => k.finger < 5
  return [a === b, a !== b && p.finger === q.finger, left(p) === left(q), Math.hypot(p.x - q.x, p.y - q.y) / 5,
    a === ' ', b === ' ', left(q), q.y === 0, q.y === 2, [0, 9, 1, 8].includes(q.finger)].map(Number)
}

/* Trains on the lines you just typed, about 140 key presses, in a few milliseconds. */
function trainTypist(lines, sentence, random = Math.random) {
  const shift = { hold: median(lines.flatMap(l => l.hold.map(log))), flight: median(lines.flatMap(l => l.flight.map(log))) }
  const rows = []
  for (const l of lines) {
    for (let i = 1; i < sentence.length; i++) {
      const f = log(l.flight[i - 1]) - shift.flight
      if (!Number.isNaN(f)) rows.push({ x: step(sentence[i - 1], sentence[i]), y: [log(l.hold[i]) - shift.hold, Math.max(-1.2, Math.min(1.6, f))] })
    }
  }
  const IN = 10, HID = 12
  const make = (n, s) => Array.from({ length: n }, () => (random() * 2 - 1) * s)
  const w = make(HID * (IN + 1), .5), v = make(2 * (HID + 1), .1)
  const run = x => {
    const h = Array.from({ length: HID }, (_, j) => Math.tanh(x.reduce((s, xi, i) => s + xi * w[j * (IN + 1) + i], w[j * (IN + 1) + IN])))
    return { h, y: [0, 1].map(k => h.reduce((s, hj, j) => s + hj * v[k * (HID + 1) + j], v[k * (HID + 1) + HID])) }
  }
  for (let t = 0; t < 150 * rows.length; t++) {
    const { x, y } = rows[Math.floor(random() * rows.length)], out = run(x), rate = .03
    const err = out.y.map((o, k) => o - y[k])
    out.h.forEach((hj, j) => {
      const back = (err[0] * v[j] + err[1] * v[HID + 1 + j]) * (1 - hj * hj)
      for (let k = 0; k < 2; k++) v[k * (HID + 1) + j] -= rate * (err[k] * hj + 1e-3 * v[k * (HID + 1) + j])
      x.forEach((xi, i) => { w[j * (IN + 1) + i] -= rate * (back * xi + 1e-3 * w[j * (IN + 1) + i]) })
      w[j * (IN + 1) + IN] -= rate * back
    })
    for (let k = 0; k < 2; k++) v[k * (HID + 1) + HID] -= rate * err[k]
  }
  const misses = rows.map(r => { const { y } = run(r.x); return [r.y[0] - y[0], r.y[1] - y[1]] })
  return text => {
    const line = { hold: [], flight: [] }
    for (let i = 0; i < text.length; i++) {
      const { y } = run(step(i ? text[i - 1] : ' ', text[i])), miss = misses[Math.floor(random() * misses.length)]
      line.hold.push(Math.exp(shift.hold + y[0] + miss[0] * .8))
      if (i) line.flight.push(Math.exp(shift.flight + y[1] + miss[1] * .8))
    }
    line.flight.push(NaN)
    return line
  }
}

/* Someone to practise on when no friend is around. */
function robot() {
  const sentence = SENTENCES[0], n = sentence.length
  return { name: 'a robot', sentence, device: 'robot', profile: {
    hold: Array(n).fill(log(.09)), flight: [...Array(n - 1).fill(log(.19)), NaN], holdSpread: Array(n).fill(.05), flightSpread: Array(n).fill(.05) } }
}
