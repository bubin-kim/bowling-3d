import assert from 'node:assert'
import { play, whoseTurn, bits, ALL } from '../rules.js?v=3'
import { ready, Sim, choose, L, STEP, solveAngle } from '../physics.js?v=3'
const X = ALL
assert.equal(play(Array(12).fill(X)).total, 300); assert(play(Array(12).fill(X)).done)
assert.equal(play(Array(21).fill(0).map((_, i) => i % 2 ? 992 : 31)).total, 150)
assert.equal(play(Array(20).fill(0).map((_, i) => i % 2 ? 0 : 7)).total, 30)
assert.equal(play([X, 7, 56]).frames[0].cum, 16)
assert.equal(play([X,X,X,X,X,X,X],5).total,150)
assert(play([0,0,0,0,0,0,0,0,X,31,992],5).done)
assert.equal(whoseTurn([play([X]), play([7])]), 1); assert.equal(whoseTurn([play([X]), play([X])]), 0)
await ready()
function run(up, shot) {
  const s = new Sim(up, shot); let n = 0
  while (!s.result && n++ < 2000) s.step()
  const d = s.result?.down ?? -1, t = s.t
  if (globalThis.CLR) { const next = (up & ~d) || ALL; s.startClear(d, next); let k = 0; while (!s.done && k++ < 600) s.step(); s.pins.forEach((p, i) => { assert.equal(!!p, !!(next >> i & 1)); if (p) assert(Math.abs(p.b.translation().y) < .01) }) }
  s.free(); return [d, t]
}
const sh = choose(ALL, .006, () => .4); assert.deepEqual(run(ALL, sh), run(ALL, sh))
assert.equal(run(ALL, { x: .4, a: .075, v: 6, s: 0 })[0], 0, 'gutter')
const t0 = Date.now()
for (const s of [0, -.4, -.8]) { let row = `spin ${s}: `; for (let o = -.02; o < .16; o += .02) { let n = 0, sum = 0; for (const v of [6, 7, 8, 9]) for (const j of [0, .004]) { const q = { x: .15, v, s }; q.a = solveAngle(q, o + j, -L + .14); const b = bits(run(ALL, q)[0]); sum += b; n += b === 10 } row += ` ${o.toFixed(2)}:${(sum / 8).toFixed(1)}/${n}` } console.log(row) }
globalThis.CLR = 1
for (const lv of [.0032, .0058, .0095]) { let tot = 0, st = 0, sp = 0, fr = 0, mt = 0; const G = 12; for (let g = 0; g < G; g++) { const m = []; let p; while (!(p = play(m)).done) { const [d, t] = run(p.up, choose(p.up, lv)); assert(d >= 0); mt = Math.max(mt, t); m.push(d) } tot += p.total; for (const f of p.frames) { fr++; st += f.marks[0] === 'X'; sp += f.marks[1] === '/' } } console.log('level', lv, 'avg', (tot / G).toFixed(0), 'strike', (st / fr).toFixed(2), 'spare', (sp / fr).toFixed(2), 'maxT', mt.toFixed(1)) }
console.log(Date.now() - t0, 'ms')
