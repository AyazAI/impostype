'use strict'
const $ = id => document.getElementById(id)
const BLUE = '#2b3cff', RED = '#ff4a3d', INK = '#1b1147', PAPER = '#c9ecd9', FAINT = '#a9d8c0'
const NEVER = 1e9

let sentence = SENTENCES[0]
let target = null        // who we are being compared with: { name, sentence, device, profile }
let mine = false         // true when the target is the person at this computer
let lines = []           // the lines typed so far while teaching
let typist = null
let rec = null           // the line being typed now
let attempt = null       // the last finished try
let tries = 0
let shown = null         // text the AI is typing instead of the sentence
let playing = null
let sound = true

/* ---- Printing ---- */

/* Letters as { ch, row, x, w } with x and w in seconds. Every row starts its clock again, so one
   long pause doesn't push the rest of the page out of line. */
function lay(text, downs, holds, rows) {
  const out = []
  let row = 0, start = downs[0]
  for (let i = 0; i < downs.length; i++) {
    if (row + 1 < rows.length && i >= rows[row + 1]) { row++; start = downs[i] }
    out.push({ ch: text[i], row, x: downs[i] - start, w: holds[i], at: downs[i] })
  }
  return out
}

function downsOf(line) {
  if (line.downs) return line.downs
  let t = 0
  return line.hold.map((_, i) => { const at = t; t += Number.isNaN(line.flight[i]) ? .2 : line.flight[i]; return at })
}

/* Split into rows of whole words, as even as possible. Returns where each row starts. */
function splitRows(text, count) {
  const starts = [0]
  for (let r = 1; r < count; r++) {
    const ideal = text.length * r / count
    let best = -1
    for (let i = starts[r - 1] + 2; i < text.length; i++) {
      if (text[i - 1] === ' ' && text[i] !== ' ' && (best < 0 || Math.abs(i - ideal) < Math.abs(best - ideal))) best = i
    }
    if (best > 0) starts.push(best); else break
  }
  return starts
}

function drawLetter(ctx, ch, x, y, w, h) {
  if (w <= 0) return
  const g = LETTERS[ch.toUpperCase()]
  if (!g) { ctx.fillRect(x, y + h * .93, w, h * .07); return }
  const [ops, thin, wide, w0, w1] = g, k = Math.min(1, Math.max(0, (w / h - w0) / (w1 - w0)))
  let i = 0
  const p = () => { const v = i % 2 ? y + h * (thin[i] + (wide[i] - thin[i]) * k) : x + w * (thin[i] + (wide[i] - thin[i]) * k); i++; return v }
  ctx.beginPath()
  for (const op of ops) {
    if (op === 'M') ctx.moveTo(p(), p())
    else if (op === 'L') ctx.lineTo(p(), p())
    else if (op === 'Q') ctx.quadraticCurveTo(p(), p(), p(), p())
    else ctx.closePath()
  }
  ctx.fill()
}

const layers = () => {
  const text = shown ? shown.text : sentence, now = performance.now() / 1000, out = []
  const add = (line, colour, alpha = 1, until = NEVER) => out.push({ downs: downsOf(line), holds: line.hold, colour, alpha, until })
  if (shown) add(shown.line, BLUE, 1, playing ? now - playing.start : NEVER)
  else {
    if (target) add(usualLine(target.profile), BLUE)
    else if (lines.length) lines.forEach(l => add(l, BLUE, .34))
    if (attempt && !rec) { add(attempt, RED); out[out.length - 1].match = Math.min(1, Math.max(0, (now - attempt.shownAt - .5) / .5)) }
    if (rec) out.push({ downs: rec.downs, holds: rec.downs.map((d, i) => (rec.ups[i] ?? now) - d), colour: target ? RED : BLUE, alpha: 1, until: NEVER })
    if (playing) out.push({ ...out[0], downs: downsOf(playing.line), holds: playing.line.hold, colour: INK, alpha: 1, until: now - playing.start, glow: true })
  }
  return { text, out }
}

let zoom = 0 // seconds that fit across the page, eased
function paint(ctx, W, top, rowH, gap, rowCount, snap) {
  const { text, out } = layers(), rows = splitRows(text, rowCount)
  if (!out.length) { // nothing typed yet: the sentence, waiting
    const longest = Math.max(...rows.map((s, r) => (rows[r + 1] ?? text.length + 1) - 1 - s)), cell = W / longest
    ctx.fillStyle = FAINT
    rows.forEach((s, r) => { for (let i = s; i < (rows[r + 1] ?? text.length); i++) if (text[i] !== ' ') drawLetter(ctx, text[i], (i - s) * cell, top + r * (rowH + gap), cell * .8, rowH) })
    return
  }
  const laid = out.map(l => ({ ...l, letters: lay(text, l.downs, l.holds, rows) }))
  for (const l of laid) { // a finished try: slide every word to where the owner's word starts
    if (l.match === undefined) continue
    const k = snap ? 1 : l.match * l.match * (3 - 2 * l.match)
    let off = 0
    l.letters.forEach((a, i) => {
      if (text[i - 1] === ' ' || !i) off = laid[0].letters[i].x - a.x
      a.x += off * k
    })
  }
  const span = l => Math.max(...l.letters.map(a => a.x + a.w))
  const owner = target || shown ? span(laid[0]) : 0
  const want = Math.max(1.3, owner, Math.min(owner ? owner * 1.35 : NEVER, ...[Math.max(...laid.map(span))]))
  zoom = snap || !zoom ? want : zoom + (want - zoom) * .18
  const px = W / zoom
  ctx.save()
  ctx.beginPath(); ctx.rect(-50, 0, W + 100, 1e5); ctx.clip()
  ctx.globalCompositeOperation = 'multiply'
  for (const l of laid) {
    ctx.fillStyle = l.colour; ctx.globalAlpha = l.alpha
    for (const a of l.letters) {
      const seen = Math.min(a.w, l.until - a.at)
      if (l.glow && l.until > a.at + a.w + .12) continue
      drawLetter(ctx, a.ch, a.x * px, top + a.row * (rowH + gap), seen * px, rowH)
    }
  }
  ctx.restore()
  if (rec && target && !snap) { // where "now" is
    const live = laid[laid.length - 1].letters, last = live[live.length - 1]
    const x = (performance.now() / 1000 - last.at + last.x) * px
    if (x < W) { ctx.fillStyle = INK; ctx.fillRect(x, top + last.row * (rowH + gap) - 4, 3, rowH + 8) }
  }
}

function frame() {
  const canvas = $('print'), W = canvas.clientWidth, narrow = W < 700, rows = narrow ? 4 : 2
  const room = innerHeight - (narrow ? (TOUCH ? 490 : 420) : 380)
  const rowH = Math.round(Math.max(narrow ? 44 : 90, Math.min(narrow ? 84 : 220, room / rows - 12))), gap = narrow ? 8 : 14
  const H = rows * (rowH + gap), dpr = Math.min(3, devicePixelRatio || 1)
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); canvas.style.height = H + 'px'
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H)
  paint(ctx, W, 4, rowH, gap, rows)
  $('prompt').style.visibility = shown ? 'hidden' : ''
  if (rec && performance.now() / 1000 - rec.last > 4) { rec = null; talk('That was a long think.', 'The line starts again. Type it in one go, the way you normally would.') }
  requestAnimationFrame(frame)
}

/* ---- Sound ---- */

let audio
function tick(space, when = 0, high = false) {
  if (!sound) return
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') audio.resume()
    const t = audio.currentTime + when, o = audio.createOscillator(), g = audio.createGain()
    o.type = 'triangle'
    o.frequency.setValueAtTime(space ? 150 : high ? 520 : 340, t); o.frequency.exponentialRampToValueAtTime(space ? 70 : high ? 220 : 130, t + .05)
    g.gain.setValueAtTime(.35, t); g.gain.exponentialRampToValueAtTime(.001, t + .09)
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + .1)
    return o
  } catch {}
}

function play(line, text, done) {
  stop()
  const downs = downsOf(line)
  playing = { line, start: performance.now() / 1000 + .15, notes: downs.map((d, i) => tick(text[i] === ' ', d + .15)) }
  playing.timer = setTimeout(() => { playing = null; done?.() }, 1000 * (downs[downs.length - 1] + line.hold[line.hold.length - 1] + .4))
}
function stop() {
  if (!playing) return
  clearTimeout(playing.timer)
  playing.notes.forEach(n => { try { n?.stop() } catch {} })
  playing = null
}

/* ---- Typing ---- */

const held = new Map()
function press(id, ch, at) {
  const t = at / 1000
  if (held.has(id)) return
  if (shown) { shown = null; zoom = 0 }
  stop()
  if (!rec && scrollY > 0) scrollTo(0, 0)
  rec ??= { downs: [], ups: [], typo: [], typos: 0, last: t }
  const i = rec.downs.length
  if (i === sentence.length) return
  if (ch !== sentence[i]) {
    if (!i) { rec = null; if (ch !== ' ') wrong(); return }
    rec.typo[i - 1] = true; rec.last = t; wrong()
    if (++rec.typos > 4) { rec = null; talk('Too many typos.', 'The line starts again. Take your time.') }
    prompt(); return
  }
  held.set(id, { rec, i })
  if (!i && tries) $('title').textContent = mine ? 'Is it still you?' : `Can you type like ${target.name}?`
  rec.downs.push(t); rec.last = t
  tick(ch === ' ', 0, !!target)
  prompt()
}
function release(id, at) {
  const h = held.get(id); held.delete(id)
  if (!h || h.rec !== rec) return
  rec.ups[h.i] = Math.max(at / 1000, rec.downs[h.i] + .005)
  if (rec.downs.length === sentence.length && rec.downs.every((_, i) => rec.ups[i])) finish()
}
function wrong() {
  $('sentence').classList.add('wrong'); setTimeout(() => $('sentence').classList.remove('wrong'), 160)
}
function finish() {
  const { downs, ups, typo } = rec, line = {
    downs: downs.map(d => d - downs[0]),
    hold: downs.map((d, i) => ups[i] - d),
    flight: downs.map((d, i) => i + 1 === downs.length || typo[i] ? NaN : downs[i + 1] - d),
  }
  rec = null
  if (target) result(line)
  else {
    lines.push(line)
    if (lines.length < LINES_TO_LEARN) taughtSome(); else taught()
  }
  prompt()
}

const letterOf = e => {
  if (e.key === ' ') return ' '
  if (/^[a-z]$/i.test(e.key)) return e.key.toLowerCase()
  const m = /^Key([A-Z])$/.exec(e.code) // other alphabets: go by where the key is
  return m && e.key.length === 1 && e.key.charCodeAt(0) > 127 ? m[1].toLowerCase() : null
}
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.target.matches?.('input')) return
  if (e.key === ' ' && e.target.matches?.('button, a') && !rec) return
  if (e.key === 'Escape') { rec = null; stop(); prompt(); return }
  const ch = letterOf(e)
  if (!ch) return
  e.preventDefault()
  if (!e.repeat) press(e.code, ch, e.timeStamp)
})
addEventListener('keyup', e => release(e.code, e.timeStamp))
addEventListener('blur', () => { held.clear(); if (rec) { rec = null; prompt() } })

function buildKeys() {
  const box = $('keys')
  for (const row of ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', ' ']) {
    const div = document.createElement('div')
    for (const ch of row.trim() || ' ') { const s = document.createElement('span'); s.dataset.key = ch; div.append(s) }
    box.append(div)
  }
  const down = new Map()
  box.addEventListener('pointerdown', e => {
    e.preventDefault()
    const k = e.target.closest('span')
    if (!k) return
    k.releasePointerCapture?.(e.pointerId)
    document.activeElement?.blur?.()
    k.classList.add('down'); down.set(e.pointerId, k); press('p' + e.pointerId, k.dataset.key, e.timeStamp)
  })
  const up = e => { down.get(e.pointerId)?.classList.remove('down'); down.delete(e.pointerId); release('p' + e.pointerId, e.timeStamp) }
  addEventListener('pointerup', up); addEventListener('pointercancel', up)
  box.addEventListener('contextmenu', e => e.preventDefault())
}

/* ---- Words ---- */

function talk(title, say) { $('title').textContent = title; $('say').textContent = say }
function prompt() {
  const i = rec ? rec.downs.length : 0, el = $('sentence')
  const part = (tag, s) => { const n = document.createElement(tag); n.textContent = s; return n }
  el.replaceChildren(part('b', sentence.slice(0, i)), part('u', sentence.slice(i, i + 1)), part('span', sentence.slice(i + 1)))
  $('count').textContent = target ? (tries ? `Try ${tries + (rec ? 1 : 0)}` : '') : `Line ${Math.min(lines.length + 1, LINES_TO_LEARN)} of ${LINES_TO_LEARN}`
}
function buttons(list) {
  $('buttons').replaceChildren(...list.map(([text, run, cls = '']) => {
    const b = document.createElement('button'); b.textContent = text; b.className = cls
    b.onclick = () => { b.blur(); run(b) }
    return b
  }))
}
function flash(b, text) { const old = b.dataset.old ??= b.textContent; b.textContent = text; clearTimeout(b.timer); b.timer = setTimeout(() => { b.textContent = old }, 1800) }
async function copy(text, b) {
  try { await navigator.clipboard.writeText(text); flash(b, 'Copied') } catch { window.prompt('Copy this:', text) }
}
const cap = s => s.replace(/(^|\. )(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase())
const site = () => location.href.split('#')[0]
const linkTo = who => site() + '#' + toLink(who)
const postOnX = text => window.open('https://x.com/intent/post?text=' + encodeURIComponent(text), '_blank', 'noopener')
const TOUCH = matchMedia('(hover: none) and (pointer: coarse)').matches
const device = () => TOUCH ? 'phone' : 'keyboard'

function start() {
  stop(); rec = attempt = shown = typist = target = null; lines = []; tries = 0; mine = false; zoom = 0
  $('share').hidden = $('ghost').hidden = true
  talk('Nobody types like you.', 'Type this line five times. An AI learns your rhythm. Then dare a friend to pass as you.')
  buttons([
    ['Another sentence', () => { sentence = SENTENCES[(SENTENCES.indexOf(sentence) + 1) % SENTENCES.length]; start() }],
    ['Try to pass as a robot', () => challenge(robot())],
  ])
  prompt()
}

function taughtSome() {
  const left = LINES_TO_LEARN - lines.length
  talk(left === 1 ? 'Last one.' : ['Again.', 'And again.', 'Halfway there.'][lines.length - 1],
    'Same line, your normal speed. Where the ink gets darker, you did the same thing twice.')
  buttons([['Start over', start]])
}

function taught() {
  const profile = learn(lines)
  target = { name: 'you', sentence, device: device(), profile }; mine = true; tries = 0; attempt = null
  typist = trainTypist(lines, sentence)
  ownPage()
}
function ownPage() {
  const { hold, flight } = target.profile, words = sentence.toUpperCase().split(' ')
  let long = 0
  flight.forEach((v, i) => { if (v > flight[long] || Number.isNaN(flight[long])) long = i })
  const before = sentence[long + 1] === ' ' || sentence[long] === ' '
  const word = words[sentence.slice(0, long + 1).trimEnd().split(' ').length - (sentence[long] === ' ' ? 0 : 1)]
  const where = !before ? `inside ${word}` : sentence[long] === ' ' ? `before ${word}` : `after ${word}`
  talk('This is how you type.', `You hold a key for ${Math.round(1000 * Math.exp(median(hold)))} milliseconds. Your longest wait is ${where}. Type the line again to see if the AI knows you, or let someone else try.`)
  buttons([['Dare a friend', () => { $('share').scrollIntoView({ block: 'center' }); $('name').focus() }, 'main'], ['Listen to it', () => play(usualLine(target.profile), sentence)], ['Start over', () => { history.replaceState(null, '', site()); start() }]])
  $('share').hidden = $('ghost').hidden = false
}

function challenge(who) {
  stop(); target = who; sentence = who.sentence; mine = false; tries = 0; attempt = rec = shown = null; lines = []; zoom = 0
  $('share').hidden = $('ghost').hidden = true
  const other = who.device !== 'robot' && who.device !== device()
  talk(`Can you type like ${who.name}?`, who.device === 'robot'
    ? 'A robot waits exactly as long after every key. Listen, then type the line just as evenly.'
    : `An AI learned ${who.name}'s rhythm, printed here in blue. Listen, then type the line the same way.` + (other ? ` Heads up: ${who.name} used a ${who.device}, which feels different from yours.` : ''))
  buttons([[`Listen to ${who.name}`, () => play(usualLine(who.profile), sentence), 'main'], ['Teach it my typing', leave]])
  prompt()
}
function leave() { history.replaceState(null, '', site()); start() }

function result(line) {
  attempt = line; attempt.shownAt = performance.now() / 1000; tries++
  const pct = Math.min(99, Math.max(1, Math.round(100 * judge(target.profile, line)))), passed = pct >= 50
  if (mine) {
    talk(`${pct}% you.`, passed ? 'The AI thinks this was you. Now hand the keyboard to someone, or send them the link.' : 'The AI thinks this was someone else. If it was you, type it once more.')
    return
  }
  const { name } = target, link = linkTo(target)
  talk(passed ? `You passed as ${name}. ${pct}%.` : `${pct}% ${name.replace(/^a /, '')}.`,
    passed ? `The AI thinks ${name} typed that.` : cap(clue(target.profile, line, sentence, name)))
  const brag = passed ? `I passed as ${name} on try ${tries}. The AI fell for it. Can you type like ${name}?` : `An AI says my typing is ${pct}% ${name}. Can you type more like ${name} than me?`
  buttons([
    [`Listen to ${name}`, () => play(usualLine(target.profile), sentence), passed ? '' : 'main'],
    ['Post my score on X', () => postOnX(`${brag}\n\n${link}`), passed ? 'main' : ''],
    ['Copy it', b => copy(`${brag} ${link}`, b)],
    ['Save picture', () => savePicture(pct)],
    ['Teach it my typing', leave],
  ])
}

function savePicture(pct) {
  const c = document.createElement('canvas'); c.width = 1600; c.height = 900
  const x = c.getContext('2d')
  x.fillStyle = PAPER; x.fillRect(0, 0, 1600, 900)
  const was = zoom
  const ink = document.createElement('canvas'); ink.width = 1600; ink.height = 900
  const i = ink.getContext('2d'); i.translate(70, 0); paint(i, 1460, 70, 260, 20, 2, true)
  x.drawImage(ink, 0, 0)
  zoom = was
  x.fillStyle = INK; x.font = '850 92px Anybody'; x.fillText(`${pct}% ${target.name.replace(/^a /, '')}`, 70, 755, 1460)
  x.font = '600 32px Anybody'; x.fillText(`${cap(target.name)} in blue, me in red. Can you type like ${target.name}?`, 70, 825, 1100)
  c.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'impostype.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) })
}

const named = () => {
  const name = cleanName($('name').value)
  if (!name) { $('name').focus(); $('name').placeholder = 'A nickname first'; return null }
  return { ...target, name }
}
$('share').onsubmit = e => { e.preventDefault(); const who = named(); if (who) copy(linkTo(who), $('copy')) }
$('post').onclick = () => { const who = named(); if (who) postOnX(`An AI learned how I type. Bet you can't pass as me:\n\n${linkTo(who)}`) }
$('ghost').onsubmit = e => {
  e.preventDefault()
  const text = $('text').value.toLowerCase().replace(/[^a-z ]/g, '').replace(/ +/g, ' ').trim()
  if (!text || !typist) { $('text').focus(); return }
  document.activeElement.blur()
  attempt = null; zoom = 0; scrollTo(0, 0)
  shown = { text, line: typist(text) }
  play(shown.line, text)
  talk('The AI, typing as you.', 'You never typed this. It guessed each hold and each pause from the five lines you gave it.')
}
$('sound').onclick = () => { sound = !sound; $('sound').textContent = sound ? 'Sound on' : 'Sound off'; $('sound').setAttribute('aria-pressed', sound); $('sound').blur(); if (!sound) playing?.notes.forEach(n => { try { n?.stop() } catch {} }) }
$('home').onclick = e => { e.preventDefault(); leave() }

function open() {
  const hash = location.hash.slice(1), who = hash && fromLink(hash)
  if (who) return challenge(who)
  start()
  if (hash) talk('That link is broken.', 'It may have been cut short. Ask for it again, or type this line five times and make your own.')
}
addEventListener('hashchange', open)
$('keys').hidden = !TOUCH
if (TOUCH) { // make room for the phone's own keyboard while someone fills in a box
  addEventListener('focusin', e => { if (e.target.matches('input')) $('keys').hidden = true })
  addEventListener('focusout', () => setTimeout(() => { $('keys').hidden = !!document.activeElement?.matches('input') }, 300)) // late, so the tap that caused it still lands
}
buildKeys()
open()
requestAnimationFrame(frame)
