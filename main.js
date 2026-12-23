import { play, whoseTurn, bits, ALL } from './rules.js'
import { ready, Sim, choose, LW, R, L, STEP, VMIN, VMAX, AMAX, SPOTS } from './physics.js'
import { Scene, BALLS } from './scene.js'
import { connect } from './net.js'

const $ = (id) => document.getElementById(id), clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const orb = (i) => `radial-gradient(circle at 34% 28%,#fff 0 5%,${BALLS[i][1]} 16%,${BALLS[i][0]} 58%)`
const load = (k, d) => { try { return JSON.parse(localStorage.getItem('bowl:' + k)) ?? d } catch { return d } }
const save = (k, v) => { try { localStorage.setItem('bowl:' + k, JSON.stringify(v)) } catch {} }
const pick = (name) => document.querySelector(`input[name=${name}]:checked`).value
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
let aim = { x: 0, a: 0, v: 7, s: 0 }, power = 0
let demoWait = 0.6
let net = null, on = null // 온라인 { opp, g, shots, again }
const st = (i) => play(G.ps[i].masks, G.N)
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
  if (changed) { aim = { x: 0, a: 0, v: 7, s: 0 }; $('spin').value = 0 } else aim.a = 0
  G.plan = kind(t) === 'cpu' ? choose(st(t).up, G.lv ?? +pick('lv')) : null
  if (G.plan) aim = { x: 0, a: 0, v: G.plan.v, s: 0 }
  scene.setBall(G.ps[t].ball); $('spin').style.setProperty('--orb', orb(G.ps[t].ball)); scene.mode = 'aim'
  setPower(0); draw()
}
const pack = (q) => [Math.round(q.x * 1e4), Math.round(q.a * 1e5), Math.round(q.v * 1e3), Math.round(q.s * 1e3)]
const unpack = (q) => ({ x: clamp(q[0] / 1e4, -LW + R, LW - R), a: clamp(q[1] / 1e5, -0.12, 0.12), v: clamp(q[2] / 1e3, 3.5, 11), s: clamp(q[3] / 1e3, -1, 1) })
function throwIt(q) { // 사람 손처럼 아주 조금씩 다르게
  const j = (k) => (Math.random() + Math.random() - 1) * k
  const p = pack({ ...q, a: q.a + (kind(G.turn) === 'cpu' ? 0 : j(0.0035)), v: q.v * (1 + j(0.015)) })
  if (G.mode === 'net') { on.shots.push([...p, -1]); tell() }
  release(p)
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
  const s = st(G.turn), mark = s.frames.at(-1).marks.at(-1)
  if (mark === 'X') {
    const all = s.frames.flatMap((f) => f.marks); let run = 0
    while (all.at(-1 - run) === 'X') run++
    shout(['스트라이크!', '더블!', '터키!'][run - 1] ?? `${run}연속!`); scene.party(); tune([523, 659, 784, 1047])
  } else if (mark === '/') { shout('스페어!'); tune([523, 784]) }
  else if (sim.gutter && !bits(down)) shout('거터')
  else shout(`${bits(down & before)}핀`)
  G.phase = 'clear'; sim.startClear(down & before, s.up)
  draw()
}
function finish(left) {
  G.phase = 'over'; draw()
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
  if (s !== 'game') { scene.mode = 'home'; scene.setBall(+pick('skin')) }
  place()
}
function place() {
  const home = document.body.dataset.screen !== 'game', narrow = innerWidth <= 700
  scene.shift(home && !narrow ? (Math.min(400, innerWidth * 0.44) + 24) / innerWidth / 2 : 0, home && narrow ? -0.36 : !home && innerHeight < 480 ? -0.06 : 0)
}
addEventListener('resize', place)
function shout(t) { const e = $('shout'); e.firstElementChild.textContent = t; e.classList.toggle('big', /!$/.test(t)); e.classList.remove('go2'); void e.offsetWidth; e.classList.add('go2') }
function draw() {
  if (!G) return
  $('board').className = G.N === 10 ? 'ten' : ''
  $('board').replaceChildren(...G.ps.map((p, i) => {
    const s = st(i), row = document.createElement('div'), live = G.phase !== 'over' && i === G.turn
    row.className = 'row' + (live ? ' on' : '')
    const who = Object.assign(document.createElement('div'), { className: 'who' }), nm = Object.assign(document.createElement('span'), { textContent: p.name }), dot = document.createElement('i')
    dot.style.background = orb(p.ball); who.append(dot, nm)
    const sm = document.createElement('small'); if (i === G.turn) sm.id = 'clock'; sm.textContent = live ? '던질 차례' : ''; nm.append(sm)
    const fr = Object.assign(document.createElement('div'), { className: 'fr' })
    for (let k = 0; k < G.N; k++) {
      const f = s.frames[k], c = document.createElement('div'), b = document.createElement('b'), t = document.createElement('span')
      for (const m of f?.marks ?? ['\u00a0']) b.append(Object.assign(document.createElement('em'), { textContent: m, className: m === 'X' ? 'x' : m === '/' ? 'sp' : '' })); t.textContent = f?.cum ?? '\u00a0'
      if (live && k === s.complete) c.className = 'now'
      c.append(b, t); fr.append(c)
    }
    row.append(who, fr, Object.assign(document.createElement('div'), { className: 'tot', textContent: Math.max(s.total, s.pins) }))
    return row
  }))
  $('tools').hidden = $('dock').hidden = G.phase === 'over'
  const up = G.phase === 'over' ? 0 : st(G.turn).up
  $('deck').innerHTML = SPOTS.map(([x, z], i) => `<circle cx="${50 + x * 84}" cy="${70 + (z + L) * 74}" r="8.5" stroke="#3a1420" stroke-width="2.5" fill="${up >> i & 1 ? '#fffaf0' : 'transparent'}" opacity="${up >> i & 1 ? 1 : 0.28}"/>`).join('')
  $('tools').classList.toggle('off', !mine()); $('spin').disabled = !mine()
  status()
}
function status() {
  let t = ''
  if (G?.phase === 'aim') {
    const k = kind(G.turn)
    if (k !== 'me') t = `${G.ps[G.turn].name} 조준 중`
    else if (power > 0.02) t = `힘 ${Math.round(power * 100)}%, 놓으면 던져요`
    else if (G.tip === 0) t = '화면을 끌어 방향을 맞추세요'
    else if (G.tip === 1) t = '공을 잡고 끌면 자리를 옮겨요'
    else if (G.tip === 2) t = '1번 핀 바로 옆을 노리면 스트라이크!'
    else if (G.mode === 'two') t = `${G.ps[G.turn].name} 차례`
  }
  $('say').textContent = t
}

// ---------- 조작 ----------
let drag = null
const cv = scene.r.domElement
cv.addEventListener('pointerdown', (e) => {
  if (!mine() || drag) return
  const g = scene.ground(e.clientX, e.clientY), ball = g && g.z > -0.9 && Math.abs(g.x - aim.x) < 0.45
  drag = { id: e.pointerId, x: e.clientX, ball, x0: aim.x, a0: aim.a, gx: g?.x, moved: false }
  cv.setPointerCapture(e.pointerId)
})
cv.addEventListener('pointermove', (e) => {
  if (!drag) { if (mine() && e.pointerType === 'mouse') { const g = scene.ground(e.clientX, e.clientY); cv.style.cursor = g && g.z > -0.9 && Math.abs(g.x - aim.x) < 0.45 ? 'grab' : 'ew-resize' } else cv.style.cursor = ''; return }
  if (e.pointerId !== drag.id || !mine()) return
  const dx = e.clientX - drag.x
  if (Math.abs(dx) > 3) drag.moved = true
  if (drag.ball) { const g = scene.ground(e.clientX, e.clientY); if (g) aim.x = clamp(drag.x0 + g.x - drag.gx, -LW + R, LW - R) }
  else aim.a = clamp(drag.a0 + dx * 0.00028, -AMAX, AMAX)
  sendAim()
})
const undrag = (e) => { if (drag?.id === e.pointerId) drag = null }
cv.addEventListener('pointerup', undrag); cv.addEventListener('pointercancel', undrag)
$('spin').addEventListener('input', () => { if (mine()) { let v = +$('spin').value; if (Math.abs(v) < 6) v = 0; aim.s = v / 100; sendAim() } })

const pw = $('power')
let pull = null
function setPower(v) {
  power = clamp(v, 0, 1); aim.v = power ? VMIN + (VMAX - VMIN) * power : aim.v
  const h = pw.clientHeight - 56
  pw.querySelector('.fill').style.height = power ? power * h + 50 + 'px' : 0
  pw.querySelector('.grip').style.transform = `translateY(${power * h}px)`
  pw.setAttribute('aria-valuenow', Math.round(power * 100))
}
pw.addEventListener('pointerdown', (e) => { if (mine()) { pull = { id: e.pointerId, y: e.clientY }; pw.setPointerCapture(e.pointerId) } })
pw.addEventListener('pointermove', (e) => { if (pull?.id === e.pointerId && mine()) { setPower((e.clientY - pull.y) / (pw.clientHeight - 56)); status(); sendAim() } })
pw.addEventListener('pointerup', (e) => { if (pull?.id !== e.pointerId) return; pull = null; if (power > 0.05) fire(); else { setPower(0); status() } })
pw.addEventListener('pointercancel', () => { pull = null; setPower(0); status() })
function fire() { if (mine()) { throwIt(aim); setPower(0) } }
addEventListener('keydown', (e) => {
  if (!mine() || e.target.matches('button,input:not([type=range])')) return
  const k = e.key, fine = e.shiftKey ? 1 : 0
  if (k === 'ArrowLeft' || k === 'ArrowRight') { if (e.target.id === 'spin') return; const d = k === 'ArrowLeft' ? -1 : 1; fine ? aim.x = clamp(aim.x + d * 0.02, -LW + R, LW - R) : aim.a = clamp(aim.a + d * 0.0008, -AMAX, AMAX) }
  else if (k === 'ArrowDown') setPower(power + 0.04)
  else if (k === 'ArrowUp') setPower(power - 0.04)
  else if (k === ' ') { if (!e.repeat) { if (!power) setPower(0.6); fire() } }
  else return
  e.preventDefault(); if (G.phase === 'aim') status(); sendAim()
})

// ---------- 온라인 ----------
const clean = (s) => String(s ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 8) || '손님'
let aimAt = 0
function sendAim() { if (G?.mode === 'net' && Date.now() - aimAt > 120) { aimAt = Date.now(); tell() } }
function tell() { if (net && on) net.set({ v: 1, name: on.name, ball: on.ball, key: on.key, with: on.opp, seek: !on.live, g: on.g, shots: on.shots, again: on.again, aim: pack(aim) }) }
async function seek() {
  if (!window.claude?.use && !$('code').value.trim()) $('copy').textContent = '이 페이지 링크 복사'; else $('copy').textContent = '친구 초대 링크 복사'
  $('copy').hidden = true; $('waitT').textContent = '연결 중'; $('waitP').textContent = '잠깐만 기다려 주세요.'
  show('wait')
  const me = on = { name: clean($('nick').value), ball: +pick('skin'), key: pick('n') + '|' + $('code').value.trim().toLowerCase(), opp: null, g: 1, shots: [], again: 0, live: false }
  try { net ??= await connect() } catch { net = null }
  if (on !== me) return
  if (!net) { $('waitT').textContent = '연결할 수 없어요'; $('waitP').textContent = '온라인 대전은 이 페이지를 공유받아 로그인한 사람끼리 할 수 있어요. 컴퓨터와 대결은 언제든 돼요.'; return }
  $('waitT').textContent = '상대를 기다려요'
  $('waitP').textContent = $('code').value.trim() ? `친구도 같은 페이지에서 온라인 대전을 고르고, 방 이름 "${$('code').value.trim()}", ${pick('n')}프레임으로 시작하면 바로 붙어요.` : `이 페이지를 연 다른 사람이 온라인 대전 ${pick('n')}프레임을 시작하면 바로 붙어요.`
  $('copy').hidden = !!window.claude?.use
  if (!window.claude?.use) $('waitP').textContent += ' 공개 중계 서버를 쓰니 닉네임에 실명은 쓰지 마세요.'
  tell()
}
function leaveNet() { if (on) { on.opp = null; on.key = null; on.live = true; tell(); on = null } }
const okShot = (q) => Array.isArray(q) && q.length === 5 && q.every(Number.isInteger) && q[4] >= -1 && q[4] <= ALL
function match() { // 서로를 고르면 시작
  const c = [...net.peers].filter(([, p]) => p.v === 1 && p.key === on.key && (p.with === net.me || (p.seek && !p.with)))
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
      const left = Math.ceil(TURN - phaseT), c = $('clock')
      if (c) c.textContent = left > 0 ? `${left}초` : ''
      if (left <= 0 && kind(G.turn) === 'me') { pull = null; aim.v = 7; throwIt(aim); setPower(0) }
    }
  }
  if (home && !sim && (demoWait -= dt) < 0) { sim = new Sim(ALL, choose(ALL, 2)); sim.demo = true; acc = 0 }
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
for (const k of ['mode', 'n', 'lv', 'skin']) (document.querySelector(`input[name=${k}][value="${memo[k] ?? { mode: 'cpu', n: 5, lv: 0, skin: 0 }[k]}"]`) ?? {}).checked = true
$('nick').value = load('nick', '손님' + (10 + Math.floor(Math.random() * 90)))
if (!window.claude?.use) { // 초대 링크로 들어오면 방 이름과 길이를 채운다
  let h = ''; try { h = decodeURIComponent(location.hash.slice(1)) } catch {}
  const m = /^(5|10)-(.{1,12})$/.exec(h)
  if (m) { $('m-net').checked = $('n' + m[1]).checked = true; $('code').value = m[2] }
}
function menu() {
  const m = pick('mode'); $('lv').hidden = m !== 'cpu'; $('netopt').hidden = m !== 'net'
  scene.setBall(+pick('skin')); save('menu', { mode: m, n: pick('n'), lv: pick('lv'), skin: pick('skin') })
}
$('home').addEventListener('change', menu)
function start() {
  drop(); const N = +pick('n'), ball = +pick('skin'), other = (ball + 1) % BALLS.length, m = pick('mode')
  save('nick', $('nick').value)
  if (m === 'net') return seek()
  begin(m, N, m === 'solo' ? [{ name: '나', ball }] : m === 'cpu' ? [{ name: '나', ball }, { name: '컴퓨터', ball: other }] : [{ name: '선공', ball }, { name: '후공', ball: other }])
}
$('start').onclick = start
const goHome = () => { leaveNet(); drop(); G = null; $('over').hidden = true; demoWait = 0.8; scene.snap = true; if (roll) roll.gain.value = 0; show('home') }
$('leave').onclick = $('home2').onclick = $('cancel').onclick = goHome
$('again').onclick = () => { if (G.mode === 'net') { on.again = on.g; tell(); $('again').disabled = true; $('again').textContent = '상대를 기다리는 중' } else begin(G.mode, G.N, G.ps) }
$('copy').onclick = async () => {
  const c = $('code').value.trim(), u = location.href.split(/[?#]/)[0] + (c ? '#' + encodeURIComponent(pick('n') + '-' + c) : '')
  try { await navigator.clipboard.writeText(u); $('copy').textContent = '복사했어요' } catch { $('waitP').textContent = u }
}
$('sound').onclick = () => { sound = !sound; save('sound', sound); label() }
const label = () => { $('sound').textContent = sound ? '소리 끄기' : '소리 켜기' }
label(); menu(); show('home')
if (location.search.includes('debug')) window.__b = { scene, tick, get G() { return G }, get sim() { return sim }, get aim() { return aim }, get on() { return on }, throwIt }
ready().then(() => { $('start').disabled = false; $('start').textContent = '시작'; scene.snap = true; requestAnimationFrame(frame) })
  .catch(() => { $('start').textContent = '불러오지 못했어요. 새로고침해 주세요' })
