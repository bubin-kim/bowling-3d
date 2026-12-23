import { play, live, whoseTurn, bits, ALL } from './rules.js?v=4'
import { ready, Sim, choose, spin, LW, R, L, STEP, VMIN, VMAX, AMAX, SPOTS } from './physics.js?v=4'
import { Scene, BALLS } from './scene.js?v=4'
import { connect } from './net.js?v=4'

const $ = (id) => document.getElementById(id), clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const orb = (i) => `radial-gradient(circle at 34% 28%,#fff 0 4%,${BALLS[i][1]} 18%,${BALLS[i][0]} 62%)`
const load = (k, d) => { try { return JSON.parse(localStorage.getItem('bowl:' + k)) ?? d } catch { return d } }
const save = (k, v) => { try { localStorage.setItem('bowl:' + k, JSON.stringify(v)) } catch {} }
const pick = (name) => document.querySelector(`input[name=${name}]:checked`).value
const FRAMES = 10
const TURN = 45

// ---------- 소리 ----------
let ac, noise, roll, sound = load('sound', true)
function wake() {
  if (ac) return ac.resume()
  ac = new AudioContext()
  noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate)
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(); roll = ac.createGain()
  s.buffer = noise; s.loop = true; f.type = 'lowpass'; f.frequency.value = 210; roll.gain.value = 0
  s.connect(f).connect(roll).connect(ac.destination); s.start()
}
addEventListener('pointerdown', wake); addEventListener('keydown', wake)
const loud = () => sound && ac && document.body.dataset.screen === 'game'
let clacks = 0
function clack(v) {
  if (!loud() || clacks > 14) return
  clacks++; setTimeout(() => clacks--, 90)
  const t = ac.currentTime + Math.random() * 0.012, g0 = Math.min(0.5, 0.05 + v * 0.06), f0 = 780 + Math.random() * 700
  for (const [f, d, k] of [[f0, 0.07, 1], [f0 * 2.7, 0.03, 0.5]]) {
    const o = ac.createOscillator(), g = ac.createGain()
    o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(g0 * k, t); g.gain.exponentialRampToValueAtTime(0.001, t + d)
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d)
  }
  const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain()
  s.buffer = noise; b.type = 'bandpass'; b.frequency.value = 1800; g.gain.setValueAtTime(g0 * 0.8, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05)
  s.connect(b).connect(g).connect(ac.destination); s.start(t, Math.random() * 0.8, 0.06)
}
function tune(notes) {
  if (!loud()) return
  notes.forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * 0.09; o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.25) })
}

// ---------- 게임 상태 ----------
const scene = new Scene($('stage'))
let G = null      // 지금 경기 { mode, N, ps: [{ name, ball, masks }], phase }
let sim = null, acc = 0, slow = 0, phaseT = 0
let aim = { x: 0, a: 0, v: 7.5, s: 0 }
let demoWait = 0.6
let net = null, on = null // 온라인 { opp, g, shots, again }
const st = (i) => play(G.ps[i].masks, G.N)
const score = (i) => live(G.ps[i].masks, G.N).score
const kind = (i) => G.mode === 'cpu' && i === 1 ? 'cpu' : G.mode === 'net' && i === 1 ? 'far' : 'me'
const mine = () => G?.phase === 'aim' && kind(G.turn) === 'me'

function begin(mode, N, ps, first = 0) {
  drop(); $('over').hidden = true
  G = { mode, N, first, ps: ps.map((p) => ({ ...p, masks: [] })), phase: 'aim', turn: 0, tip: load('tip', 0) }
  if (document.body.dataset.screen !== 'game') scene.fly = 1.4
  show('game'); next()
}
/** 온라인에서는 나를 늘 첫 줄에 두고, 순서만 first로 정한다 */
function turnNow() {
  const s = G.ps.map((_, i) => st(i))
  if (G.first && s.length === 2) { const t = whoseTurn([s[1], s[0]]); return t < 0 ? t : 1 - t }
  return whoseTurn(s)
}
function next() {
  drop()
  const t = turnNow()
  if (t < 0) return finish()
  const changed = t !== G.turn || !st(t).mid
  G.turn = t; G.phase = 'aim'; phaseT = 0
  if (changed) aim = { x: 0, a: 0, v: 7.5, s: 0 }; else aim.a = 0
  G.plan = kind(t) === 'cpu' ? choose(st(t).up, nerve()) : null
  if (G.plan) aim = { x: 0, a: 0, v: G.plan.v, s: 0 }
  drag = null; scene.setBall(G.ps[t].ball); scene.tint(G.ps.length > 1 ? G.ps[t].ball : null); scene.mode = 'aim'
  draw()
}
/** 컴퓨터의 조준 오차. 중상 실력이 기본이고, 점수가 벌어지면 조금 흔들리거나 더 집중해서 끝까지 접전이 되게 한다 */
function nerve() {
  const lead = score(1) - score(0), e = lead > 28 ? 0.036 : lead > 10 ? 0.027 : lead < -30 ? 0.008 : lead < -12 ? 0.0115 : 0.018
  return e * (Math.random() < 0.05 ? 3 : 1) // 가끔은 컴퓨터도 삐끗한다
}
const pack = (q) => [Math.round(q.x * 1e4), Math.round(q.a * 1e5), Math.round(q.v * 1e3), Math.round(q.s * 1e3)]
const unpack = (q) => ({ x: clamp(q[0] / 1e4, -LW + R, LW - R), a: clamp(q[1] / 1e5, -0.12, 0.12), v: clamp(q[2] / 1e3, 3.5, 11), s: clamp(q[3] / 1e3, -1, 1) })
function throwIt(q) { // 사람 손처럼 아주 조금씩 다르게
  const j = (k) => (Math.random() + Math.random() - 1) * k
  const p = pack({ ...q, a: q.a + (kind(G.turn) === 'cpu' ? 0 : j(0.003)), v: q.v * (1 + j(0.015)) })
  if (G.mode === 'net') { on.shots.push([...p, -1]); tell() }
  release(p)
}
/** 사람이 던진 공: 겨눈 대로 가려다 손에서 걸린 회전만큼 휜다 */
function toss(off, v, curve = 0) {
  throwIt({ x: aim.x, a: clamp(aim.a + off * 0.075 + (Math.random() + Math.random() - 1) * 0.005, -0.12, 0.12), v, s: clamp(spin() + curve, -1, 1) })
}
function release(p) {
  sim = new Sim(st(G.turn).up, unpack(p)); acc = 0; slow = 0
  G.phase = 'roll'; scene.mode = 'roll'; scene.ballZ = 0
  if (kind(G.turn) === 'me' && G.tip < 3) save('tip', ++G.tip)
  draw()
}
function drop() { sim?.free(); sim = null }
function settled(down) {
  const p = G.ps[G.turn], before = st(G.turn).up
  p.masks.push(down & before)
  const s = st(G.turn), mark = s.frames.at(-1).marks.at(-1), l = live(p.masks, G.N), plus = l.gain ? `보너스 +${l.gain}` : ''
  if (mark === 'X') {
    const all = s.frames.flatMap((f) => f.marks); let run = 0
    while (all.at(-1 - run) === 'X') run++
    shout(['스트라이크', '더블', '터키'][run - 1] ?? `${run}연속 스트라이크`, plus || (l.owe ? '다음 두 번이 보너스 점수' : '')); scene.party(); tune([523, 659, 784, 1047])
  } else if (mark === '/') { shout('스페어', plus || (l.owe ? '다음 한 번이 보너스 점수' : '')); tune([523, 784]) }
  else if (sim.gutter && !bits(down)) shout('거터', '도랑에 빠졌어요')
  else shout(`${bits(down & before)}핀`, plus)
  G.phase = 'clear'; sim.startClear(down & before, s.up)
  draw()
}
function finish(left) {
  G.phase = 'over'; $('shout').classList.remove('go2'); $('sheet').hidden = true; draw()
  const [a, b] = G.ps.map((_, i) => st(i).total)
  let t, m
  $('overS').replaceChildren(...G.ps.map((p, i) => { const d = document.createElement('div'), o = document.createElement('i'), n = document.createElement('span'), b = document.createElement('b'); o.style.background = orb(p.ball); n.textContent = p.name; b.textContent = st(i).total; d.append(o, n, b); return d }))
  if (left) { t = '이겼어요'; m = '상대가 나갔어요.' }
  else if (G.ps.length === 1) {
    const key = 'best' + G.N, best = load(key, 0)
    t = `${a}점`; m = a > best ? '최고 기록이에요!' : `최고 기록은 ${best}점이에요.`
    if (a > best) save(key, a)
  } else { t = a === b ? '비겼어요' : G.mode === 'two' ? `${G.ps[a > b ? 0 : 1].name} 승리` : a > b ? '이겼어요' : '졌어요'; m = a === b ? '막상막하였어요.' : `${Math.abs(a - b)}점 차이예요.` }
  $('overT').textContent = t; $('overP').textContent = m
  $('again').hidden = !!left; $('again').disabled = false; $('again').textContent = '한 판 더'
  $('over').hidden = false; $('again').focus({ preventScroll: true })
}

// ---------- 화면 ----------
function show(s) {
  document.body.dataset.screen = s
  if (s !== 'game') { scene.mode = 'home'; scene.setBall(+pick('skin')); scene.tint(null) }
  place()
}
function place() {
  const home = document.body.dataset.screen !== 'game', narrow = innerWidth <= 700
  scene.shift(home && !narrow ? 0.17 : 0, home && narrow ? -0.24 : 0)
}
addEventListener('resize', place)
function shout(t, sub = '') { const e = $('shout'); e.firstElementChild.textContent = t; e.lastElementChild.textContent = sub; if (/스|더블|터키/.test(t)) scene.flash(t, sub || '나이스!'); e.classList.toggle('big', /스|더블|터키/.test(t)); e.classList.remove('go2'); void e.offsetWidth; e.classList.add('go2') }
function draw() {
  if (!G) return
    $('board').replaceChildren(...G.ps.map((p, i) => {
    const s = st(i), row = document.createElement('div'), live = G.phase !== 'over' && i === G.turn
    row.className = 'row' + (live ? ' on' : '')
    const who = Object.assign(document.createElement('div'), { className: 'who' }), nm = Object.assign(document.createElement('span'), { textContent: p.name }), dot = document.createElement('i')
    dot.style.background = orb(p.ball); who.append(dot, nm)
    const sm = document.createElement('small'); sm.textContent = live ? '던질 차례' : ''; nm.append(sm)
    const fr = Object.assign(document.createElement('div'), { className: 'fr' })
    for (let k = 0; k < G.N; k++) {
      const f = s.frames[k], c = document.createElement('div'), b = document.createElement('b'), t = document.createElement('span')
      for (const m of f?.marks ?? ['\u00a0']) b.append(Object.assign(document.createElement('em'), { textContent: m, className: m === 'X' ? 'x' : m === '/' ? 'sp' : '' })); t.textContent = f?.cum ?? '\u00a0'
      if (live && k === s.complete) c.className = 'now'
      c.append(b, t); fr.append(c)
    }
    row.append(who, fr, Object.assign(document.createElement('div'), { className: 'tot', textContent: score(i) }))
    return row
  }))
  $('hud').hidden = G.phase === 'over'; document.body.classList.toggle('rolling', G.phase !== 'aim')
  const s = st(G.turn), max = score, over = G.phase === 'over'
  $('fr').textContent = `${Math.min(G.N, s.complete + 1)}/${G.N}`
  $('sc').replaceChildren(...G.ps.map((p, i) => {
    const e = Object.assign(document.createElement('span'), { className: !over && i === G.turn && G.ps.length > 1 ? 'on' : '' }), b = document.createElement('b')
    e.textContent = G.ps.length > 1 ? p.name + ' ' : '점수 '; b.textContent = max(i); e.append(b); return e
  }))
  scene.board(G.ps.map((p, i) => ({ name: p.name, score: max(i), color: BALLS[p.ball][1], on: !over && i === G.turn })), over ? '경기 끝' : `${Math.min(G.N, s.complete + 1)}프레임`)
  $('deck').innerHTML = SPOTS.map(([x, z], i) => `<circle cx="${50 + x * 92}" cy="${76 + (z + L) * 80}" r="9.5" fill="#fff1d6" opacity="${s.up >> i & 1 ? 1 : 0.2}"/>`).join('')
  $('deck').style.visibility = s.mid && !over ? '' : 'hidden'
  if (!(G.phase === 'aim' && G.mode === 'net')) $('clockbox').textContent = ''
  status()
}
let slowTip = 0
function status() {
  let t = '', hand = false
  if (G?.phase === 'aim') {
    if (kind(G.turn) !== 'me') t = `${G.ps[G.turn].name} 차례`
    else if (slowTip) t = '더 빠르게 튕겨 보세요'
    else if (G.tip === 1) t = '공이 휘어요. 조금 오른쪽을 노리세요'
    else if (G.tip === 2) t = '옆으로 끌면 자리와 방향이 바뀌어요'
    else { t = G.mode === 'two' ? `${G.ps[G.turn].name}, 위로 튕겨서 던지세요` : '위로 튕겨서 던지세요'; hand = true }
  }
  $('say').firstElementChild.hidden = !hand; $('say').lastElementChild.textContent = t; $('say').hidden = !t
}

// ---------- 조작 ----------
let drag = null
const cv = scene.r.domElement
const onBall = (g) => g && g.z > -1.1 && Math.abs(g.x - aim.x) < 0.42
cv.addEventListener('pointerdown', (e) => {
  $('sheet').hidden = true
  if (!mine() || drag) return
  const g = scene.ground(e.clientX, e.clientY)
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, ball: onBall(g), x0: aim.x, a0: aim.a, gx: g?.x, side: false, tr: [{ x: e.clientX, y: e.clientY, t: e.timeStamp, ax: aim.x, aa: aim.a }] }
  cv.setPointerCapture(e.pointerId)
})
cv.addEventListener('pointermove', (e) => {
  if (!drag) { cv.style.cursor = mine() ? 'grab' : ''; return }
  if (e.pointerId !== drag.id || !mine()) return
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y
  if (!drag.side && Math.abs(dx) > 9 && Math.abs(dx) > Math.abs(dy) * 1.2) { drag.side = true; drag.x = e.clientX; drag.gx = scene.ground(e.clientX, drag.y)?.x }
  else if (drag.side) {
    if (drag.ball) { const g = scene.ground(e.clientX, drag.y); if (g && drag.gx != null) aim.x = clamp(drag.x0 + g.x - drag.gx, -LW + R, LW - R) }
    else aim.a = clamp(drag.a0 + (e.clientX - drag.x) * 0.0003, -AMAX, AMAX)
    sendAim()
  }
  drag.tr.push({ x: e.clientX, y: e.clientY, t: e.timeStamp, ax: aim.x, aa: aim.a })
  if (drag.tr.length > 60) drag.tr.shift()
})
/** 손을 뗄 때 위로 튕겼는지 본다. 튕긴 방향이 조준선에서 벗어난 만큼 공도 빗나간다 */
cv.addEventListener('pointerup', (e) => {
  if (drag?.id !== e.pointerId) return
  const tr = drag.tr; drag = null
  if (!mine()) return
  const z = { x: e.clientX, y: e.clientY, t: e.timeStamp }
  let k = tr.length - 1
  while (k > 0 && z.t - tr[k - 1].t < 260 && tr[k - 1].y >= tr[k].y) k--
  const f = tr[k], up = f.y - z.y, side = z.x - f.x, H = innerHeight, speed = up / H / Math.max(0.03, (z.t - f.t) / 1000)
  const tried = tr[0].y - z.y > H * 0.05 && !(up > Math.max(36, H * 0.05) && speed >= 0.35)
  if (!tried && (up < Math.max(36, H * 0.05) || up < Math.abs(side))) return
  if (tried) { slowTip = 1; status(); setTimeout(() => { slowTip = 0; status() }, 1600); return }
  aim.x = f.ax; aim.a = f.aa
  const off = clamp(Math.atan2(side, up) - scene.slope(aim), -0.6, 0.6)
  // 손끝을 휘어 튕기면 그쪽으로 회전이 더 걸린다
  const pts = [...tr.slice(k), z], h = pts[pts.length >> 1], d = (p, q) => Math.atan2(q.x - p.x, Math.max(1, p.y - q.y))
  const curve = pts.length > 4 ? clamp((d(h, z) - d(f, h)) * 0.8, -0.45, 0.45) : 0
  toss(off, VMIN + 1 + (VMAX - VMIN - 1) * clamp((speed - 0.5) / 2.6, 0, 1), curve)
})
cv.addEventListener('pointercancel', () => { drag = null })
addEventListener('keydown', (e) => {
  if (!mine() || e.target.matches('button,input')) return
  const k = e.key, d = k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0
  if (d) e.shiftKey ? aim.x = clamp(aim.x + d * 0.02, -LW + R, LW - R) : aim.a = clamp(aim.a + d * 0.0008, -AMAX, AMAX)
  else if (k === ' ') { if (!e.repeat) toss((Math.random() + Math.random() - 1) * 0.12, 7.6) }
  else return
  e.preventDefault(); sendAim()
})

// ---------- 온라인 ----------
const clean = (s) => String(s ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 8) || '손님'
let aimAt = 0
function sendAim() { if (G?.mode === 'net' && Date.now() - aimAt > 120) { aimAt = Date.now(); tell() } }
function tell() { if (net && on) net.set({ v: 2, name: on.name, ball: on.ball, key: on.key, with: on.opp, seek: !on.live, g: on.g, shots: on.shots, again: on.again, aim: pack(aim) }) }
async function seek() {
  if (!window.claude?.use && !$('code').value.trim()) $('copy').textContent = '이 페이지 링크 복사'; else $('copy').textContent = '친구 초대 링크 복사'
  $('copy').hidden = true; $('waitT').textContent = '연결 중'; $('waitP').textContent = '잠깐만 기다려 주세요.'
  show('wait')
  const me = on = { name: clean($('nick').value), ball: +pick('skin'), key: FRAMES + '|' + $('code').value.trim().toLowerCase(), opp: null, g: 1, shots: [], again: 0, live: false }
  try { net ??= await connect() } catch { net = null }
  if (on !== me) return
  if (!net) { $('waitT').textContent = '연결할 수 없어요'; $('waitP').textContent = '온라인 대전은 이 페이지를 공유받아 로그인한 사람끼리 할 수 있어요. 컴퓨터와 대결은 언제든 돼요.'; return }
  $('waitT').textContent = '상대를 기다려요'
  $('waitP').textContent = $('code').value.trim() ? `친구도 같은 페이지에서 온라인 대전을 고르고, 방 이름을 "${$('code').value.trim()}"(으)로 맞추면 바로 붙어요.` : `이 페이지를 연 다른 사람이 온라인 대전을 시작하면 바로 붙어요.`
  $('copy').hidden = !!window.claude?.use
  if (!window.claude?.use) $('waitP').textContent += ' 공개 중계 서버를 쓰니 닉네임에 실명은 쓰지 마세요.'
  tell()
}
function leaveNet() { if (on) { on.opp = null; on.key = null; on.live = true; tell(); on = null } }
const okShot = (q) => Array.isArray(q) && q.length === 5 && q.every(Number.isInteger) && q[4] >= -1 && q[4] <= ALL
function match() { // 서로를 고르면 시작
  const c = [...net.peers].filter(([, p]) => p.v === 2 && p.key === on.key && (p.with === net.me || (p.seek && !p.with)))
  c.sort(([a, p], [b, q]) => (q.with === net.me) - (p.with === net.me) || (a < b ? -1 : 1))
  const to = c[0]?.[0] ?? null
  if (to !== on.opp) { on.opp = to; tell() }
  if (to && c[0][1].with === net.me) { on.live = true; tell(); startNet() }
}
function startNet() {
  const p = net.peers.get(on.opp), low = net.me < on.opp
  on.lost = 0; on.i = 0
  begin('net', +on.key.split('|')[0], [{ name: on.name, ball: on.ball }, { name: clean(p.name), ball: clamp(p.ball | 0, 0, BALLS.length - 1) }], low === (on.g % 2 === 1) ? 0 : 1)
}
function netTick(dt) {
  if (!net || !on) return
  if (!on.live) return match()
  const p = net.peers.get(on.opp), here = p && p.with === net.me
  on.lost = here ? 0 : on.lost + dt
  if (G.phase === 'over') {
    if (!here) { if (on.lost > 3 && !$('again').hidden) { $('again').hidden = true; $('overP').textContent += ' 상대가 나갔어요.' } return }
    if (on.again === on.g && (p.again === on.g || p.g === on.g + 1)) { on.g++; on.shots = []; tell(); startNet() }
    else if (p.again === on.g && on.again !== on.g) $('again').textContent = '한 판 더 (상대가 기다려요)'
    return
  }
  if (on.lost > (p ? 2 : 10)) return finish(true)
  if (!here || p.g !== on.g || !Array.isArray(p.shots)) return
  if (kind(G.turn) !== 'far') return
  const q = p.shots[on.i]
  if (G.phase === 'aim') {
    if (okShot(q)) { G.farShot = on.i++; release(q) }
    else if (Array.isArray(p.aim) && p.aim.length === 4 && p.aim.every(Number.isFinite)) { const t = unpack(p.aim), f = 1 - Math.exp(-dt * 10); for (const k of ['x', 'a', 's']) aim[k] += (t[k] - aim[k]) * f }
  } else if (G.phase === 'verify') { const r = p.shots[G.farShot]; if (okShot(r) && r[4] >= 0) settled(r[4]); else if ((phaseT += dt) > 8) settled(sim.result.down) }
}

// ---------- 매 순간 ----------
function tick(dt) {
  if (on) netTick(dt)
  const home = document.body.dataset.screen !== 'game'
  if (G?.phase === 'aim' && !home) {
    phaseT += dt
    const p = G.plan
    if (p) { const k = clamp(phaseT / 1.1, 0, 1), e = k * k * (3 - 2 * k); aim.x = p.x * e; aim.a = p.a * e; aim.s = p.s * e; if (phaseT > 1.6) throwIt(p) }
    else if (G.mode === 'net') {
      const left = Math.ceil(TURN - phaseT), c = $('clockbox')
      if (c) c.textContent = left > 0 ? `${left}초` : ''
      if (left <= 0 && kind(G.turn) === 'me') toss(0, 7.5)
    }
  }
  if (home && !sim && (demoWait -= dt) < 0) { sim = new Sim(ALL, choose(ALL, 0.004)); sim.demo = true; acc = 0 }
  if (sim) {
    const zb = sim.ball.translation().z
    if (!slow && sim.hitAt) slow = 1.1
    const scale = slow > 0.02 && !sim.clear ? 0.4 : 1
    if (slow > 0.02) slow = Math.max(0.02, slow - dt)
    acc = Math.min(acc + dt * scale, 0.1)
    while (acc >= STEP) { acc -= STEP; for (const h of sim.step()) clack(h) }
    if (roll) roll.gain.setTargetAtTime(loud() && !sim.clear && zb > -L - 0.8 ? 0.5 : 0, ac.currentTime, 0.05)
    scene.live(sim)
    if (sim.result && !sim.clear) {
      if (sim.demo) sim.startClear(sim.result.down, ALL)
      else if (G.phase === 'roll') {
        if (kind(G.turn) === 'far') { G.phase = 'verify'; phaseT = 0 }
        else { if (G.mode === 'net') { on.shots.at(-1)[4] = sim.result.down; tell() } settled(sim.result.down) }
      }
    }
    if (sim.done) { if (sim.demo) { drop(); demoWait = 0.8 } else if (G.phase === 'clear') next() }
  }
  if (!sim) home ? scene.still(ALL, null) : G.phase === 'aim' ? scene.still(st(G.turn).up, aim, kind(G.turn) !== 'cpu') : scene.still(ALL, null)
}
let last = 0
function frame(t) { const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t; tick(dt); scene.render(dt); requestAnimationFrame(frame) }
// 탭이 뒤로 가 있어도 온라인 상대가 기다리지 않게 진행한다
setInterval(() => { if (document.hidden && on) for (let i = 0; i < 20; i++) tick(0.05) }, 1000)

// ---------- 메뉴 ----------
$('skins').innerHTML = BALLS.map((_, i) => `<label><input type="radio" name="skin" id="skin${i}" value="${i}" aria-label="공 ${i + 1}"><i style="background:${orb(i)}"></i></label>`).join('')
const memo = load('menu', {})
;($('skin' + (memo.skin ?? 0)) ?? $('skin0')).checked = true
$('nick').value = load('nick', '손님' + (10 + Math.floor(Math.random() * 90)))
if (!window.claude?.use) { // 초대 링크로 들어오면 방 이름과 길이를 채운다
  let h = ''; try { h = decodeURIComponent(location.hash.slice(1)) } catch {}
  if (h && h.length <= 12) { $('code').value = h; $('netopt').hidden = false; $('modes').hidden = true }
}
function menu() { scene.setBall(+pick('skin')); save('menu', { skin: pick('skin') }) }
$('home').addEventListener('change', menu)
const nets = (v) => { $('netopt').hidden = !v; $('modes').hidden = v }
function start(m) {
  drop(); const ball = +pick('skin'), other = (ball + 1) % BALLS.length
  begin(m, FRAMES, m === 'solo' ? [{ name: '나', ball }] : m === 'cpu' ? [{ name: '나', ball }, { name: '컴퓨터', ball: other }] : [{ name: '선공', ball }, { name: '후공', ball: other }])
}
for (const m of ['cpu', 'two', 'solo']) $('m-' + m).onclick = () => start(m)
$('m-net').onclick = () => nets(true); $('netback').onclick = () => nets(false)
$('netopt').onsubmit = (e) => { e.preventDefault(); save('nick', $('nick').value); drop(); seek() }
$('info').onclick = () => { $('sheet').hidden = !$('sheet').hidden }
const goHome = () => { leaveNet(); drop(); G = null; $('over').hidden = true; demoWait = 0.8; scene.snap = true; if (roll) roll.gain.value = 0; show('home') }
$('leave').onclick = $('home2').onclick = $('cancel').onclick = goHome
$('again').onclick = () => { if (G.mode === 'net') { on.again = on.g; tell(); $('again').disabled = true; $('again').textContent = '상대를 기다리는 중' } else begin(G.mode, G.N, G.ps) }
$('copy').onclick = async () => {
  const c = $('code').value.trim(), u = location.href.split(/[?#]/)[0] + (c ? '#' + encodeURIComponent(c) : '')
  try { await navigator.clipboard.writeText(u); $('copy').textContent = '복사했어요' } catch { $('waitP').textContent = u }
}
$('sound').onclick = () => { sound = !sound; save('sound', sound); label() }
const label = () => { $('sound').setAttribute('aria-label', sound ? '소리 끄기' : '소리 켜기'); $('sound').classList.toggle('mute', !sound) }
label(); menu(); show('home')
if (location.search.includes('debug')) window.__b = { scene, tick, get G() { return G }, get sim() { return sim }, get aim() { return aim }, choose, nerve, toss, get on() { return on }, throwIt }
ready().then(() => { document.body.classList.add('ready'); for (const b of document.querySelectorAll('#modes button')) b.disabled = false; scene.snap = true; requestAnimationFrame(frame) })
  .catch(() => { $('m-cpu').textContent = '불러오지 못했어요. 새로고침해 주세요' })
