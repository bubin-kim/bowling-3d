// 볼링 점수 계산. 화면과 무관하다.
export const ALL = 1023
export const bits = (m) => { let n = 0; for (; m; m &= m - 1) n++; return n }

// 핀 자리: [줄, 칸]. 같은 줄 옆이거나 앞뒤로 맞닿은 핀끼리 이웃이다
const AT = []; for (let y = 0; y < 4; y++) for (let k = 0; k <= y; k++) AT.push([y, k])
const near = (a, b) => { const [y, k] = AT[a], [v, u] = AT[b]; return y === v ? Math.abs(k - u) === 1 : v === y + 1 ? u === k || u === k + 1 : y === v + 1 ? k === u || k === u + 1 : false }
/** 1번 핀은 쓰러지고 남은 핀이 서로 떨어져 있으면 스플릿 */
export function split(up) {
  const p = AT.map((_, i) => i).filter((i) => up >> i & 1)
  if (up & 1 || p.length < 2) return false
  const seen = new Set([p[0]])
  for (const i of seen) for (const j of p) if (near(i, j)) seen.add(j)
  return seen.size < p.length
}
/** masks: 던질 때마다 쓰러진 핀(비트). 프레임별 기록과 지금 서 있는 핀을 돌려준다 */
export function play(masks, N = 10) {
  const frames = [], rolls = []
  let f = null, up = ALL, fresh = true // fresh: 새로 세운 핀에 던지는 첫 공
  for (const m of masks) {
    if (!f) { f = { r: [], marks: [], split: [], at: rolls.length, cum: null }; frames.push(f); up = ALL; fresh = true }
    const last = frames.length === N, d = m & up, n = bits(d)
    up &= ~d
    f.marks.push(fresh && n === 10 ? 'X' : !fresh && up === 0 ? '/' : n ? String(n) : '-')
    f.split.push(fresh && split(up)); fresh = up === 0
    f.r.push(n); rolls.push(n)
    if (last) {
      if (up === 0) up = ALL
      const k = f.r.length
      if (k === 3 || (k === 2 && f.r[0] !== 10 && f.r[0] + f.r[1] < 10)) f.done = true
    } else if (up === 0 || f.r.length === 2) f.done = true
    if (f.done && !last) { f = null; up = ALL }
  }
  let sum = 0
  for (const [i, fr] of frames.entries()) {
    const [a, b, c] = rolls.slice(fr.at)
    let v
    if (i === N - 1) v = fr.done ? fr.r.reduce((x, y) => x + y, 0) : null
    else if (a === 10) v = c == null ? null : 10 + b + c
    else if (a + b === 10) v = c == null ? null : 10 + c
    else v = b == null ? null : a + b
    if (v == null) break
    fr.cum = sum += v
  }
  const complete = frames.filter((x) => x.done).length
  return { frames, up, complete, done: complete === N, total: sum, pins: rolls.reduce((x, y) => x + y, 0), mid: !!frames.at(-1) && !frames.at(-1).done }
}
/** 지금까지 번 점수. 스트라이크는 다음 두 번, 스페어는 다음 한 번의 핀이 보너스로 바로 더해진다. gain은 마지막 투구의 보너스 */
export function live(masks, N = 10) {
  const { frames, pins } = play(masks, N)
  let owe = [], bonus = 0, gain = 0
  frames.forEach((f, i) => f.r.forEach((n, k) => {
    gain = n * owe.length; bonus += gain
    owe = owe.map((x) => x - 1).filter(Boolean)
    if (i < N - 1) { if (f.marks[k] === 'X') owe.push(2); else if (f.marks[k] === '/') owe.push(1) }
  }))
  return { score: pins + bonus, gain, owe: owe.length }
}
/** 두 사람이 한 프레임씩 번갈아 친다 */
export function whoseTurn(states) {
  if (states.every((s) => s.done)) return -1
  if (states.length === 1) return 0
  const [a, b] = states
  return a.complete <= b.complete && !a.done ? 0 : 1
}
