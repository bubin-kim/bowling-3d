// 볼링장 그리기. 게임 규칙은 모른다.
import * as THREE from 'three'
import { L, LW, GUT, R, SPOTS, PIN_H, DECK_END, pinR, path } from './physics.js?v=6'

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const C = { led: '#ffdca0', cream: '#fff1d6' }
export const BALLS = [['#0c4a66', '#6fd0d8', '#d9a86a'], ['#7a1f33', '#f0846a', '#ffd9a8'], ['#2b2366', '#8d86ff', '#f3b7d8'], ['#1d1d22', '#b9bcc6', '#e8b45a'], ['#0e5a46', '#7fe0b0', '#f1e2a0']]
const PITCH = 2.5
const rng = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647

function canvas(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}
function planks(g, w, h, n, seed, marks) {
  const r = rng(seed), cw = w / n
  for (let i = 0; i < n; i++) for (let y = -r() * h * 0.2; y < h;) {
    const len = h * (0.12 + r() * 0.16)
    g.fillStyle = `hsl(${30 + r() * 6} ${44 + r() * 9}% ${56 + r() * 9}%)`
    g.fillRect(i * cw, y, cw + 1, len)
    g.strokeStyle = 'rgba(70,35,10,.13)'; g.lineWidth = 1
    for (let k = 0; k < 3; k++) { const x = (i + r()) * cw; g.beginPath(); g.moveTo(x, y); g.lineTo(x + r() * 3, y + len); g.stroke() }
    g.fillStyle = 'rgba(90,45,10,.28)'; g.fillRect(i * cw, y, cw, 1.5)
    y += len
  }
  g.fillStyle = 'rgba(100,50,10,.2)'
  for (let i = 0; i <= n; i++) g.fillRect(i * cw - 0.6, 0, 1.2, h)
  marks?.(g, w, h)
}
const pinProfile = () => {
  const p = [new THREE.Vector2(0, 0)]
  for (let i = 0; i <= 44; i++) { const h = PIN_H * (i < 30 ? i / 30 * 0.86 : 0.86 + 0.14 * Math.sin((i - 30) / 14 * Math.PI / 2)); p.push(new THREE.Vector2(Math.max(0.0001, pinR(h)), h)) }
  return p
}

const blank = (n) => ({ rows: [0, 1].map(() => ({ name: '', total: '', cells: Array.from({ length: 10 }, () => ({ m: ['', ''], red: [] })) })), who: `${n}번 레인`, gap: 0, kmh: '-' })

export class Scene {
  constructor(el) {
    this.el = el
    const r = this.r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    r.setPixelRatio(Math.min(devicePixelRatio, 2))
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15
    el.append(r.domElement)
    const s = this.s = new THREE.Scene()
    s.background = new THREE.Color('#0b0d16'); s.fog = new THREE.Fog('#0b0d16', 13, 30)
    s.environment = this.env(); s.environmentIntensity = 0.5
    this.cam = new THREE.PerspectiveCamera(34, 1, 0.05, 60)
    this.eye = new THREE.Vector3(0, 1.35, 3.3); this.look = new THREE.Vector3(0, 0.1, -6)
    this.mode = 'home'; this.time = 0; this.fly = 0; this.lit = 0; this.show = 0; this.shake = 0; this.off = { x: 0, y: 0 }; this.offTo = { x: 0, y: 0 }
    s.add(new THREE.HemisphereLight('#aab6e6', '#3a2418', 0.75))
    const sun = new THREE.DirectionalLight('#ffd9a8', 1.35)
    sun.position.set(0.9, 7, 1.5); sun.target.position.set(0, 0, -5.4)
    sun.castShadow = true; sun.shadow.mapSize.set(1024, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.01
    Object.assign(sun.shadow.camera, { left: -1.8, right: 1.8, top: 8, bottom: -8, near: 1, far: 16 })
    s.add(sun, sun.target)
    const light = (c, i, d, x, y, z, k = 1.5) => { const p = new THREE.PointLight(c, i, d, k); p.position.set(x, y, z); s.add(p); return p }
    this.key = light('#fff0d6', 9, 4.2, 0, 0.78, -L + 0.85)
    for (const x of [-PITCH, PITCH]) light('#ffe2bd', 2.2, 3, x, 0.75, -L + 0.8)
    light('#ffd7a0', 7, 7, 0, 3, 1.2)
    this.building(); this.screens(); this.players()
    new ResizeObserver(() => this.resize()).observe(el)
    this.resize()
  }
  env() {
    const e = new THREE.Scene(), g = new THREE.PMREMGenerator(this.r)
    e.background = new THREE.Color('#0d1020')
    const add = (w, h, x, y, z, c, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); e.add(m) }
    for (const x of [-2.5, 2.5]) add(0.35, 7, x, 5, 0, '#ffe3b8', 9)
    add(12, 0.5, 0, 2.2, -8, '#ffcf90', 5); add(14, 5, 0, -4, 0, '#7a5530', 0.6); add(3, 3, -8, 1, 2, '#4a62c8', 1.2)
    return g.fromScene(e, 0.03).texture
  }
  mesh(geo, mat, x = 0, y = 0, z = 0, cast = false) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; this.s.add(m); return m
  }
  building() {
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), std = (color, roughness = 0.6, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o })
    const len = -DECK_END, ink = '#2a1512'
    const laneTex = canvas(1024, 4096, (g, w, h) => planks(g, w, h, 39, 77, (g) => {
      const Y = (z) => h * (1 + z / len), X = (x) => w * (0.5 + x / (2 * LW))
      // 가운데는 어둑하고 핀 쪽과 앞쪽만 밝다
      const q = g.createLinearGradient(0, 0, 0, h)
      for (const [k, a] of [[0, 0.05], [0.1, 0.12], [0.17, 0.5], [0.42, 0.4], [0.75, 0.1], [1, 0]]) q.addColorStop(k, `rgba(52,20,18,${a})`)
      g.fillStyle = q; g.fillRect(0, 0, w, h)
      g.fillStyle = ink
      for (let k = -3; k <= 3; k++) { const x = X(k * 0.135), y = Y(-3.6 + Math.abs(k) * 0.26); g.beginPath(); g.moveTo(x, y - 70); g.lineTo(x + 20, y + 20); g.lineTo(x - 20, y + 20); g.fill() }
      g.fillStyle = 'rgba(80,38,18,.7)'
      for (const k of [-4, -3, -2, 2, 3, 4]) { g.beginPath(); g.ellipse(X(k * 0.1), Y(-1.7), 9, 19, 0, 0, 7); g.fill() }
      g.fillStyle = 'rgba(30,12,10,.4)'; for (const [x, z] of SPOTS) { g.beginPath(); g.ellipse(X(x), Y(z), 24, 14, 0, 0, 7); g.fill() }
    }))
    const lane = std('#ffffff', 0.78, { map: laneTex, transparent: true, opacity: 0.93, envMapIntensity: 0.35 }) // 기름기 적은 나무
    const dim = std('#8d7f86', 0.8, { map: laneTex, transparent: true, opacity: 0.93, envMapIntensity: 0.35 })
    const floor = std('#14152a', 0.55), gut = std('#12101c', 0.7, { side: THREE.BackSide }), dark = std('#08070d', 0.9), fin = std('#34386e', 0.4)
    this.led = new THREE.MeshBasicMaterial({ color: C.led, toneMapped: false })
    this.ledTo = new THREE.Color(C.led)
    const quiet = new THREE.MeshBasicMaterial({ color: '#4b4454', toneMapped: false })
    const back = new THREE.MeshBasicMaterial({ toneMapped: false, map: canvas(256, 256, (g, w, h) => {
      const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#0d1420'); q.addColorStop(0.75, '#1c2f3c'); q.addColorStop(1, '#0c121b'); g.fillStyle = q; g.fillRect(0, 0, w, h)
      for (let i = 0; i < 12; i++) { g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(0, i * h / 12, w, 5); g.fillStyle = 'rgba(160,210,230,.1)'; g.fillRect(0, i * h / 12 + 5, w, 2) }
    }) })
    for (let i = -2; i <= 2; i++) {
      const x = i * PITCH, w = LW + GUT, c = PITCH - 2 * w
      this.mesh(new THREE.PlaneGeometry(LW * 2, len).rotateX(-Math.PI / 2), i ? dim : lane, x, 0, -len / 2)
      for (const s of [-1, 1]) {
        this.mesh(box(0.012, 0.16, len), std('#3a2418'), x + s * (LW - 0.006), -0.081, -len / 2)
        this.mesh(new THREE.CylinderGeometry(GUT / 2, GUT / 2, len + 1, 16, 1, true).rotateX(Math.PI / 2), gut, x + s * (LW + GUT / 2), -0.04, -len / 2 - 0.5)
        this.mesh(box(0.05, 0.86, 2.2), fin, x + s * (w + 0.03), 0.4, -L - 0.75)
        this.mesh(box(0.054, 0.012, 2.2), i ? quiet : this.led, x + s * (w + 0.03), 0.6, -L - 0.75)
        this.mesh(box(0.022, 0.02, L + 0.2), i ? quiet : this.led, x + s * (w + 0.014), 0.034, -L / 2 + 0.1)
      }
      this.mesh(box(c, 0.12, len + 0.2), floor, x + PITCH / 2, -0.035, -len / 2 + 0.1)
      this.mesh(box(PITCH, 0.6, 0.02), dark, x, -0.3, DECK_END)
      this.mesh(new THREE.PlaneGeometry(PITCH, 1.6), back, x, 0.3, DECK_END - 1.07)
    }
    // 어프로치
    const at = canvas(1024, 2048, (g, w, h) => planks(g, w, h, 26, 5, (g) => {
      g.fillStyle = 'rgba(255,236,214,.3)'; g.fillRect(0, 0, w, h)
      g.fillStyle = 'rgba(50,20,14,.75)'; for (const y of [0.09, 0.32]) for (let k = -3; k <= 3; k++) { g.beginPath(); g.ellipse(w / 2 + k * w * 0.12, h * y, 9, 9, 0, 0, 7); g.fill() }
    }))
    this.mesh(new THREE.PlaneGeometry((LW + GUT) * 2, 5).rotateX(-Math.PI / 2), std('#fff', 0.6, { map: at }), 0, 0.001, 2.5)
    this.mesh(new THREE.PlaneGeometry(PITCH * 5, 5).rotateX(-Math.PI / 2), floor, 0, -0.004, 2.5)
    this.mesh(new THREE.PlaneGeometry(LW * 2, 0.02).rotateX(-Math.PI / 2), std('#f3dcae'), 0, 0.003, 0)
    // 나무 살 벽: 가운데 간접조명에서 멀어질수록 어둡다
    const H = 4, W = PITCH * 5, y0 = 0.8, mz = -L + 0.42
    const wood = canvas(4096, 1024, (g, w, h) => {
      const r = rng(9), n = 78, sw = w / n
      g.fillStyle = '#0b0807'; g.fillRect(0, 0, w, h)
      for (let i = 0; i < n; i++) {
        const x = i * sw, a = sw * 0.72, q = g.createLinearGradient(x, 0, x + a, 0), k = r() * 7
        q.addColorStop(0, `hsl(24 46% ${15 + k}%)`); q.addColorStop(0.12, `hsl(27 52% ${36 + k}%)`); q.addColorStop(0.3, `hsl(24 45% ${22 + k}%)`); q.addColorStop(1, `hsl(20 45% ${10 + k / 2}%)`)
        g.fillStyle = q; g.fillRect(x, 0, a, h)
        g.strokeStyle = 'rgba(0,0,0,.14)'; for (let j = 0; j < 3; j++) { const u = x + r() * a; g.beginPath(); g.moveTo(u, 0); g.lineTo(u + r() * 4 - 2, h); g.stroke() }
      }
      const glow = h * 0.66, q = g.createLinearGradient(0, 0, 0, h)
      q.addColorStop(0, 'rgba(6,8,16,.93)'); q.addColorStop(0.4, 'rgba(6,8,16,.62)'); q.addColorStop(0.655, 'rgba(6,8,16,.05)'); q.addColorStop(0.665, 'rgba(6,8,16,.55)'); q.addColorStop(1, 'rgba(6,8,16,.35)')
      g.fillStyle = q; g.fillRect(0, 0, w, h)
      const u = g.createLinearGradient(0, glow - 190, 0, glow); u.addColorStop(0, 'rgba(255,170,90,0)'); u.addColorStop(1, 'rgba(255,180,100,.34)'); g.globalCompositeOperation = 'lighter'; g.fillStyle = u; g.fillRect(0, glow - 190, w, 190); g.globalCompositeOperation = 'source-over'
    })
    const wall = (k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: wood, toneMapped: false })); m.scale.y = k; m.position.set(0, k * (y0 + H / 2), mz); this.s.add(m) }
    wall(1); wall(-1)
    const line = (w, h, y, c) => { for (const k of [1, -1]) { const m = new THREE.Mesh(box(w, h, 0.03), new THREE.MeshBasicMaterial({ color: c, toneMapped: false })); m.position.set(0, k * y, mz + 0.12); this.s.add(m); if (k > 0 && y < 1) this.lip = m.material } }
    line(W, 0.022, y0 + H * 0.34, '#ffcf94')
    line(W, 0.026, y0 + 0.01, '#fff3dc')
    // 핀 위의 남색 가림판
    const vent = canvas(512, 256, (g, w, h) => {
      const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#1b2b4e'); q.addColorStop(1, '#0a1226'); g.fillStyle = q; g.fillRect(0, 0, w, h)
      for (let i = 0; i < 11; i++) { g.fillStyle = 'rgba(0,0,0,.42)'; g.fillRect(26, 34 + i * 18, w - 52, 5); g.fillStyle = 'rgba(150,180,255,.12)'; g.fillRect(26, 39 + i * 18, w - 52, 2) }
      g.fillStyle = '#04070f'; g.fillRect(0, 0, 5, h); g.fillRect(w - 5, 0, 5, h)
    })
    const vm = new THREE.MeshBasicMaterial({ map: vent, toneMapped: false })
    for (let i = -7; i <= 7; i++) for (const k of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(PITCH / 3, 0.42), vm); m.scale.y = k; m.position.set(i * PITCH / 3, k * (y0 + 0.24), mz + 0.08); this.s.add(m) }
  }
  /** 레인 위 전광판 */
  screens() {
    const make = () => { const c = document.createElement('canvas'); c.width = 1200; c.height = 540; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return [c.getContext('2d'), t] }
    ;[this.tv, this.tvT] = make()
    this.others = [-2, -1, 1, 2].map((i) => [i, ...make()])
    const tex = { 0: this.tvT }; for (const [i, , t] of this.others) tex[i] = t
    for (const i of [-2, -1, 0, 1, 2]) {
      const z = -L + 0.66, y = 1.7
      this.mesh(new THREE.BoxGeometry(1.76, 0.82, 0.07), new THREE.MeshStandardMaterial({ color: '#0b0c16', roughness: 0.35 }), i * PITCH, y, z)
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.765), new THREE.MeshBasicMaterial({ map: tex[i], toneMapped: false, color: i ? '#8a8a92' : '#ffffff' })); m.position.set(i * PITCH, y, z + 0.04); this.s.add(m)
    }
    this.data = null; this.paint()
    const text = '볼링나컴퓨터선후공프레임스트라이크스페어더블터키보너스다음두한번이점수합계차속도경기끝연속환영니!0123456789+'
    Promise.all([document.fonts?.load('60px Jua', text), document.fonts?.load("italic 800 60px 'Exo 2'", '0123456789X/-')]).then(() => this.paint()).catch(() => {})
  }
  board(d) { this.data = d; if (!(this.show > 0)) this.paint() }
  flash(t, sub) { this.say = [t, sub]; this.show = 2.6; this.paint() }
  paint() {
    const w = 1200, h = 540, g = this.tv
    if (this.show > 0) { // 글씨만 깔끔하게
      const [t, sub] = this.say
      g.fillStyle = '#0c0d18'; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'
      g.font = `${t.length > 6 ? 130 : 190}px Jua, sans-serif`; g.fillStyle = '#fff6e4'; g.fillText(t, w / 2, sub ? h * 0.42 : h * 0.52)
      if (sub) { g.font = '66px Jua, sans-serif'; g.fillStyle = '#ffcf7a'; g.fillText(sub, w / 2, h * 0.75) }
    } else if (!this.data) {
      this.sheet(g, blank(14))
    } else this.sheet(g, this.data)
    this.tvT.needsUpdate = true
    if (this.idle) return
    for (const [i, c, t] of this.others) { this.sheet(c, blank(i + 14)); t.needsUpdate = true }
    this.idle = document.fonts?.check("60px Jua", '번') ?? true
  }
  /** 볼링장 점수판: 위에 프레임 번호, 칸마다 투구 표시와 누적 점수 */
  sheet(g, d) {
    const w = 1200, h = 540, n = d.rows.length, N = d.rows[0].cells.length, x0 = 22, wn = 178, wt = 138, cw = (w - x0 * 2 - wn - wt) / N, y0 = 74, rh = n > 1 ? 162 : 190, num = (px) => { g.font = `italic 800 ${px}px 'Exo 2', Verdana, sans-serif` }, ko = (px) => { g.font = `${px}px Jua, sans-serif` }
    const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#d2400f'); bg.addColorStop(1, '#8f1f0a'); g.fillStyle = bg; g.fillRect(0, 0, w, h)
    g.textBaseline = 'middle'; g.textAlign = 'center'; num(40); g.fillStyle = '#5df0a0'
    for (let k = 0; k < N; k++) g.fillText(k + 1, x0 + wn + cw * (k + 0.5), 42)
    ko(36); g.fillText('합계', w - x0 - wt / 2, 42)
    d.rows.forEach((p, i) => {
      const y = y0 + i * (rh + 8), plate = g.createLinearGradient(0, y, 0, y + rh)
      plate.addColorStop(0, p.on ? '#ffb43a' : '#f0641e'); plate.addColorStop(1, p.on ? '#e07a10' : '#a82a0a'); g.fillStyle = plate; g.fillRect(x0, y, wn, rh); g.fillRect(w - x0 - wt, y, wt, rh)
      g.fillStyle = '#fff'; g.textAlign = 'center'; ko(54); g.fillText(p.name, x0 + wn / 2, y + rh / 2 + 3, wn - 16); num(66); g.fillText(p.total, w - x0 - wt / 2, y + rh / 2 + 2, wt - 14)
      p.cells.forEach((c, k) => {
        const x = x0 + wn + cw * k, now = p.on && k + 1 === p.now, q = g.createLinearGradient(0, y, 0, y + rh)
        q.addColorStop(0, now ? '#ffe9a6' : '#eaf4f7'); q.addColorStop(1, now ? '#ffc84a' : '#a9c5d0'); g.fillStyle = q; g.fillRect(x + 1.5, y, cw - 3, rh)
        const u = c.m.length; num(u > 2 ? 36 : 46)
        c.m.forEach((t, j) => { g.fillStyle = c.red[j] ? '#d3141e' : '#12161d'; g.fillText(t, x + cw * (j + 0.5) / u, y + rh * 0.29) })
        num(46); g.fillStyle = '#12161d'; g.fillText(c.cum ?? '', x + cw / 2, y + rh * 0.73, cw - 8)
      })
    })
    const fy = h - 58
    g.textAlign = 'left'; ko(52); g.fillStyle = '#fff'; g.fillText(d.who, x0 + 6, fy + 4)
    g.textAlign = 'right'; ko(38); g.fillStyle = '#5df0a0'; g.fillText('km/h', w - x0 - 6, fy + 4); num(48); g.fillStyle = '#ffe27a'; g.fillText(d.kmh, w - x0 - 104, fy + 2)
    if (n > 1) { ko(38); g.fillStyle = '#5df0a0'; g.fillText('점수 차', w - 440, fy + 4); g.strokeStyle = '#ffe27a'; g.lineWidth = 4; g.strokeRect(w - 424, fy - 34, 112, 68); num(48); g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText(d.gap, w - 368, fy + 2) }
  }
  players() {
    const tex = canvas(8, 512, (g, w, h) => {
      const b = (a, c, col) => { g.fillStyle = col; g.fillRect(0, h * (1 - c), w, h * (c - a)) }
      b(0, 1, '#fffaf0'); b(0, 0.035, '#d8c8ae'); b(0.655, 0.69, '#c9283a'); b(0.725, 0.76, '#c9283a')
    })
    const geo = new THREE.LatheGeometry(pinProfile(), 28), p = geo.attributes.position, uv = geo.attributes.uv
    for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5, p.getY(i) / PIN_H)
    const mat = new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.12 })
    // 거울상은 레인 아래에 뒤집어 놓은 같은 물체다
    this.mirror = new THREE.Group(); this.mirror.scale.y = -1; this.s.add(this.mirror)
    this.pins = SPOTS.map(() => { const m = this.mesh(geo, mat, 0, 0, 0, true), q = new THREE.Mesh(geo, mat); this.mirror.add(q); return [m, q] })
    const stat = new THREE.InstancedMesh(geo, mat, 40), rs = stat.clone(), M = new THREE.Matrix4()
    let n = 0
    for (const i of [-2, -1, 1, 2]) for (const [x, z] of SPOTS) { M.makeTranslation(x + i * PITCH, 0, z); stat.setMatrixAt(n, M); rs.setMatrixAt(n++, M) }
    stat.frustumCulled = rs.frustumCulled = false
    this.s.add(stat); this.mirror.add(rs)
    const bg = new THREE.SphereGeometry(R, 48, 32)
    this.ballMat = new THREE.MeshPhysicalMaterial({ roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 })
    this.ball = [this.mesh(bg, this.ballMat, 0, R, 0, true), new THREE.Mesh(bg, this.ballMat)]
    this.mirror.add(this.ball[1])
    this.skins = BALLS.map(([a, b, c], i) => canvas(1024, 512, (g, w, h) => {
      const r = rng(31 + i * 7), q = g.createLinearGradient(0, 0, w, h)
      q.addColorStop(0, a); q.addColorStop(0.5, '#0a0f1c'); q.addColorStop(1, a); g.fillStyle = a; g.fillRect(0, 0, w, h); g.globalAlpha = 0.55; g.fillStyle = q; g.fillRect(0, 0, w, h); g.lineCap = 'round'
      for (let k = 0; k < 90; k++) {
        g.strokeStyle = k % 3 ? b : c; g.globalAlpha = 0.12 + r() * 0.5; g.lineWidth = k < 14 ? 16 + r() * 26 : 1.5 + r() * 7; if (k < 14) g.globalAlpha *= 0.5
        let x = r() * w, y = h * (0.05 + r() * 0.9); g.beginPath(); g.moveTo(x, y)
        g.bezierCurveTo(x + r() * 260 - 130, y + r() * 200 - 100, x + r() * 360 - 180, y + r() * 240 - 120, x + r() * 460 - 230, y + r() * 220 - 110); g.stroke()
      }
      g.globalAlpha = 1; g.fillStyle = '#05060a'
      for (const [x, y] of [[0.24, 0.3], [0.285, 0.3], [0.262, 0.43]]) { g.beginPath(); g.ellipse(w * x, h * y, 14, 16, 0, 0, 7); g.fill() }
    }))
    this.setBall(0)
    // 바닥에 닿는 부드러운 그림자
    const blob = canvas(128, 128, (g) => { const q = g.createRadialGradient(64, 64, 6, 64, 64, 62); q.addColorStop(0, 'rgba(8,3,8,.62)'); q.addColorStop(0.45, 'rgba(8,3,8,.25)'); q.addColorStop(1, 'rgba(8,3,8,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128) })
    this.blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, toneMapped: false }), 11)
    this.blobs.frustumCulled = false; this.blobs.renderOrder = 1; this.s.add(this.blobs)
    this.bar = this.mesh(new THREE.BoxGeometry((LW + GUT) * 2 - 0.03, 0.28, 0.05), new THREE.MeshStandardMaterial({ color: '#26305e', roughness: 0.35 }), 0, 5, 0, true)
    // 안내선
    this.dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.021, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff6e2', transparent: true, opacity: 0.78, depthWrite: false, toneMapped: false }), 18)
    this.dots.frustumCulled = false; this.dots.renderOrder = 2; this.s.add(this.dots)
    // 꽃가루
    this.conf = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.05, 0.03), new THREE.MeshBasicMaterial({ side: 2 }), 140)
    this.conf.frustumCulled = false; this.conf.visible = false; this.s.add(this.conf)
    this.bits = []
    for (let i = 0; i < 140; i++) this.conf.setColorAt(i, new THREE.Color(['#fff1d6', '#ffcf7a', '#e8a04a', '#7fd6dc', '#fff'][i % 5]))
  }
  /** 레인 옆 조명 색. 지금 던지는 사람의 공 색을 따른다 */
  tint(i) { this.ledTo.set(i == null ? C.led : BALLS[i][1]).lerp(new THREE.Color('#ffffff'), 0.25) }
  shade() {
    const M = new THREE.Matrix4()
    const one = (i, m, r) => { const p = m.position, k = m.visible && p.y > -0.06 && p.y < 0.5 ? r * (1 + p.y * 2) : 0; M.makeScale(k, 1, k).setPosition(p.x, 0.0025, p.z); this.blobs.setMatrixAt(i, M) }
    this.pins.forEach(([m], i) => one(i, m, 0.2)); one(10, { visible: this.ball[0].visible, position: this.ball[0].position.clone().setY(this.ball[0].position.y - R) }, 0.33)
    this.blobs.instanceMatrix.needsUpdate = true
  }
  setBall(i) { this.ballMat.map = this.skins[i % this.skins.length]; this.ballMat.needsUpdate = true }
  put([a, b], p, q) { a.position.copy(p); a.quaternion.copy(q); b.position.copy(p); b.quaternion.copy(q); a.visible = b.visible = true; b.visible = p.y > -0.05 }
  hide([a, b]) { a.visible = b.visible = false }
  /** 던지기 전: up은 서 있는 핀, aim은 { x, a, v, s } */
  still(up, aim, guide) {
    const q = new THREE.Quaternion()
    this.pins.forEach((m, i) => up >> i & 1 ? this.put(m, new THREE.Vector3(SPOTS[i][0], 0, SPOTS[i][1]), q) : this.hide(m))
    this.bar.visible = false
    this.dots.visible = !!(aim && guide)
    if (!aim) return this.hide(this.ball)
    this.put(this.ball, new THREE.Vector3(aim.x, R, 0), q.setFromEuler(new THREE.Euler(-0.5, 0.35, 0)))
    this.ballX = aim.x
    if (!guide) return
    const p = path({ ...aim, s: aim.s * 0.7 }, -L * 0.46), M = new THREE.Matrix4(), S = new THREE.Vector3()
    for (let i = 0; i < 18; i++) {
      const [x, z] = p[Math.min(p.length - 1, Math.floor((i + 0.9) / 18.5 * p.length))], k = (1.2 - i / 30) * Math.min(1, (18 - i) / 6)
      M.makeScale(k, 1, k * 1.7).setPosition(x, 0.004, z - 0.12); this.dots.setMatrixAt(i, M)
    }
    this.dots.instanceMatrix.needsUpdate = true
  }
  /** 물리 세계의 지금 모습 */
  live(sim) {
    this.dots.visible = false
    this.pins.forEach((m, i) => { const p = sim.pins[i]; p ? this.put(m, p.b.translation(), p.b.rotation()) : this.hide(m) })
    if (sim.ball) { this.put(this.ball, sim.ball.translation(), sim.ball.rotation()); this.ballZ = sim.ball.translation().z }
    this.bar.visible = !!sim.bar
    if (sim.bar) this.bar.position.copy(sim.bar.translation())
  }
  party() {
    if (calm) return
    this.lit = 2.6
    this.conf.visible = true
    this.bits = Array.from({ length: 140 }, () => ({ p: new THREE.Vector3((Math.random() - 0.5) * 3, 1.4 + Math.random() * 1.6, -L + 0.8 + Math.random() * 3), v: Math.random() * 0.5 + 0.5, a: Math.random() * 6, w: 3 + Math.random() * 6 }))
  }
  resize() {
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1
    this.r.setSize(w, h); this.cam.aspect = w / h
    this.fov = Math.max(33, 2 * Math.atan(Math.tan(22 * Math.PI / 360) / this.cam.aspect) * 180 / Math.PI)
    this.shift()
  }
  /** 화면 일부가 패널에 가릴 때 장면을 옮긴다(화면 비율) */
  shift(x = this.offTo.x, y = this.offTo.y) { this.offTo = { x, y } }
  slide(f) {
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1
    this.off.x += (this.offTo.x - this.off.x) * f; this.off.y += (this.offTo.y - this.off.y) * f
    this.cam.setViewOffset(w, h, -this.off.x * w, -this.off.y * h, w, h)
  }
  /** 조준선이 화면에서 기운 각도(라디안, 오른쪽이 +) */
  slope(aim) {
    const w = this.el.clientWidth, h = this.el.clientHeight, a = new THREE.Vector3(aim.x, 0, 0).project(this.cam), b = new THREE.Vector3(aim.x + Math.tan(aim.a) * 6, 0, -6).project(this.cam)
    return Math.atan2((b.x - a.x) * w, (b.y - a.y) * h)
  }
  ground(cx, cy) {
    const b = this.r.domElement.getBoundingClientRect(), v = new THREE.Vector3((cx - b.left) / b.width * 2 - 1, 1 - (cy - b.top) / b.height * 2, 0.5).unproject(this.cam).sub(this.cam.position)
    if (v.y > -0.001) return null
    const p = this.cam.position.clone().addScaledVector(v, -this.cam.position.y / v.y)
    return { x: p.x, z: p.z }
  }
  render(dt) {
    this.time += dt
    this.led.color.lerp(this.ledTo, Math.min(1, dt * 4)); if (this.lit > 0) { this.lit -= dt; const k = 0.55 + 0.45 * Math.sin(this.time * 22); this.led.color.copy(this.ledTo).multiplyScalar(0.4 + k); this.key.intensity = 9 + 7 * k * Math.max(0, this.lit / 2.6) } else this.key.intensity = 9
    if (this.show > 0 && (this.show -= dt) <= 0) this.paint()
    this.shade()
    let e, l, fov = this.fov, k = this.fly > 0 ? 2.6 : 4; this.fly -= dt
    if (this.mode === 'home') { const t = calm ? 0 : Math.sin(this.time * 0.13); const far = this.cam.aspect < 0.9; e = [0.95 + t * 0.25, far ? 0.75 : 0.62, -L + (far ? 5.4 : 3.9)]; l = [0.02, far ? 0.3 : 0.62, -L]; fov = Math.max(36, this.fov * 0.9); k = 2 }
    else if (this.mode === 'aim') { const x = this.ballX ?? 0; const tall = this.cam.aspect < 0.8; e = [x * 0.35, tall ? 1.95 : 1.75, tall ? 3.15 : 4.1]; l = [x * 0.12, 0.05, tall ? -4.6 : -3.9] }
    else { const z = Math.max(this.ballZ ?? 0, -L + 0.4); const tall = this.cam.aspect < 0.8, near = z < -L * 0.5; e = [0, 1.3, Math.max(z + 3.2, -L + (tall ? 5.3 : 4.7))]; l = [0, near ? (tall ? 0.62 : 0.98) : 0.2, Math.max(-L - 0.3, z - 5)]; k = 5 }
    const f = this.snap ? 1 : 1 - Math.exp(-dt * k); this.snap = false
    this.slide(f)
    this.eye.lerp(new THREE.Vector3(...e), f); this.look.lerp(new THREE.Vector3(...l), f)
    this.cam.fov += (fov - this.cam.fov) * f
    this.cam.position.copy(this.eye)
    if (this.shake > 0) { this.shake = Math.max(0, this.shake - dt * 3); if (!calm) { const k = this.shake ** 2 * 0.045; this.cam.position.y += Math.sin(this.time * 95) * k; this.cam.position.x += Math.sin(this.time * 71) * k * 0.5 } }
    this.cam.lookAt(this.look); this.cam.updateProjectionMatrix()
    if (this.conf.visible) {
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1)
      let any = false
      this.bits.forEach((b, i) => { if (b.p.y > 0.01) { b.p.y -= b.v * dt; b.p.x += Math.sin(b.a) * dt * 0.2; b.a += b.w * dt; any = true } else b.p.y = -9; M.compose(b.p, Q.setFromEuler(E.set(b.a, b.a * 0.7, 0)), one); this.conf.setMatrixAt(i, M) })
      this.conf.instanceMatrix.needsUpdate = true; this.conf.visible = any
    }
    this.r.render(this.s, this.cam)
  }
}
