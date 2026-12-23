/* node test.js            checks the link, the judge and the typist
   node test.js data.csv   also scores the judge on the CMU typing data (see README) */
const fs = require('fs'), vm = require('vm'), assert = require('assert')
const load = f => fs.readFileSync(__dirname + '/' + f, 'utf8')
vm.runInThisContext(load('judge.js') + load('model.js').replace("'use strict'", '') + '\nthis.M = { learn, judge, clue, toLink, fromLink, robot, trainTypist, usualLine, SENTENCES, LINES_TO_LEARN, median }')
const { learn, judge, clue, toLink, fromLink, robot, trainTypist, usualLine, SENTENCES, LINES_TO_LEARN, median } = M

let seed = 7
const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647 }
const wobble = (line, s) => ({ hold: line.hold.map(v => v * Math.exp((random() - .5) * s)), flight: line.flight.map(v => v * Math.exp((random() - .5) * s)) })

const sentence = SENTENCES[1]
const person = () => { const pace = .12 + random() * .12; return { hold: [...sentence].map(() => .07 + random() * .06), flight: [...sentence].map((c, i) => i === sentence.length - 1 ? NaN : pace * (.6 + random() * 1.4)) } }
const me = person(), you = person()
const lines = Array.from({ length: 5 }, () => wobble(me, .3)), profile = learn(lines)

const link = toLink({ name: 'Zoë 🎹', sentence, device: 'keyboard', profile }), back = fromLink(link)
assert.equal(back.name, 'Zoë 🎹'); assert.equal(back.sentence, sentence)
back.profile.flight.forEach((v, i) => assert(Number.isNaN(v) ? i === sentence.length - 1 : Math.abs(v - profile.flight[i]) < .02))
for (const bad of ['', 'x', 'AAAA', link.slice(0, 60), '%%%']) assert.equal(fromLink(bad), null)

const mine = judge(back.profile, wobble(me, .3)), yours = judge(back.profile, you)
assert(mine > .5 && yours < .5, `${mine} ${yours}`)
assert(judge(profile, { hold: me.hold, flight: me.flight.map((v, i) => i === 4 ? NaN : v) }) > .5)
const bot = robot(); assert(judge(bot.profile, usualLine(bot.profile)) > .5); assert(judge(bot.profile, wobble(me, 0)) < .5)
assert.match(clue(profile, { hold: me.hold, flight: me.flight.map(v => v * 2) }, sentence, 'Zoë'), /Too slow/)

const typed = trainTypist(lines, sentence, random)('hello there')
assert.equal(typed.hold.length, 11); assert(typed.hold.every(v => v > .02 && v < .5))
console.log(`ok. ${JUDGE.flat(2).length} numbers. me ${(100 * mine).toFixed()}%, someone else ${(100 * yours).toFixed()}%. link ${link.length} characters`)

if (process.argv[2]) {
  const [head, ...rows] = fs.readFileSync(process.argv[2], 'utf8').trim().split(/\r?\n/).map(l => l.replace(/"/g, '').split(','))
  const H = head.flatMap((c, i) => c.startsWith('H.') ? i : []), D = head.flatMap((c, i) => c.startsWith('DD.') ? i : [])
  const people = {}
  for (const r of rows) (people[r[0]] ??= []).push({ hold: H.map(i => +r[i]), flight: [...D.map(i => +r[i]), NaN] })
  const all = Object.values(people), pick = a => a[Math.floor(random() * a.length)]
  let own = 0, stranger = 0, copy = 0, n = 10000
  const at = (l, part) => median(l[part].map(Math.log))
  for (let k = 0; k < n; k++) {
    const a = pick(all), s = Math.floor(random() * (a.length - 30)), p = learn(a.slice(s, s + LINES_TO_LEARN)), later = () => a[s + LINES_TO_LEARN + Math.floor(random() * 20)]
    let b; do b = pick(all); while (b === a)
    const theirs = pick(b), pace = later()
    const paced = Object.fromEntries(['hold', 'flight'].map(q => [q, theirs[q].map(v => v * Math.exp(at(pace, q) - at(theirs, q)))]))
    own += judge(p, later()) > .5; stranger += judge(p, theirs) > .5; copy += judge(p, paced) > .5
  }
  const q = f => { const a = Array.from({ length: 2000 }, f).sort((x, y) => x - y); return [.1, .5, .9].map(k => Math.round(100 * a[2000 * k])).join(' / ') }
  const some = own_ => { const a = pick(all), s = Math.floor(random() * (a.length - 30)); let b = a; if (!own_) while (b === a) b = pick(all); return judge(learn(a.slice(s, s + 5)), own_ ? a[s + 5 + Math.floor(random() * 20)] : pick(b)) }
  console.log('scores, low / middle / high: owner', q(() => some(true)), ' stranger', q(() => some(false)))
  const pc = v => (100 * v / n).toFixed(1) + '%'
  console.log(`${all.length} people. The owner passes ${pc(own)}, a stranger ${pc(stranger)}, a stranger at the owner's speed ${pc(copy)}`)
}
