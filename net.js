// 같은 페이지를 연 사람들과 상태를 나눈다. 각자 자기 상태 전체를 계속 알리므로 메시지가 빠져도 다음 것으로 맞춰진다.
// claude.ai 안에서는 페이지의 room 기능을, 다른 곳(GitHub Pages 등)에 올리면 공개 MQTT 중계 서버를 쓴다.
const id = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (v) => 'abcdefghjkmnpqrstuvwxyz23456789'[v % 31]).join('')

export async function connect() {
  const net = { me: null, peers: new Map(), up: () => true, set() {} }
  const heard = new Map()
  const beat = (send, every) => {
    let state = null, last = 0
    net.set = (s) => { state = s; last = Date.now(); send({ id: net.me, s }) }
    setInterval(() => {
      const n = Date.now()
      if (state && n - last > every) { last = n; send({ id: net.me, s: state }) }
      for (const [k, t] of heard) if (n - t > 9000) { heard.delete(k); net.peers.delete(k) }
    }, 500)
    return (m) => { if (m && typeof m.id === 'string' && m.id !== net.me && m.s && typeof m.s === 'object' && (net.peers.has(m.id) || net.peers.size < 300)) { heard.set(m.id, Date.now()); net.peers.set(m.id, m.s) } }
  }
  if (new URLSearchParams(location.search).has('tabs')) { // 개발용: 같은 브라우저의 두 탭
    net.me = id()
    const c = new BroadcastChannel('bowl'), got = beat((m) => c.postMessage(m), 1000)
    c.onmessage = (e) => got(e.data)
    return net
  }
  if (window.claude?.use) {
    const room = await window.claude.use('room')
    if (!room) return null
    let dead = false
    room.onPeers(({ peers }) => {
      net.peers.clear()
      for (const p of peers) {
        if (p.sameTab) net.me = p.peer
        else if (p.kind === 'viewer' && p.presence?.s && typeof p.presence.s === 'object') net.peers.set(p.peer, p.presence.s)
      }
    }, () => { dead = true })
    net.up = () => !dead && room.connected()
    net.set = (s) => { room.presence({ s }).catch(() => {}) }
    for (let i = 0; i < 100 && !net.me && !dead; i++) await new Promise((r) => setTimeout(r, 100))
    return net.me ? net : null
  }
  net.me = id()
  await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/mqtt@5.10.1/dist/mqtt.min.js'; s.onload = ok; s.onerror = no; document.head.append(s) })
  const topic = 'bowling3d-hobby/v2/hall', seen = []
  const cs = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'].map((u) => window.mqtt.connect(u, { reconnectPeriod: 3000, queueQoSZero: false }))
  let n = 0
  const got = beat((m) => { const t = JSON.stringify({ ...m, n: ++n }); for (const c of cs) if (c.connected) c.publish(topic, t) }, 2000)
  for (const c of cs) {
    c.on('connect', () => c.subscribe(topic)); c.on('error', () => {})
    c.on('message', (_, b) => {
      if (b.length > 5000) return
      try { const m = JSON.parse(b.toString()); if ((seen[m.id] ?? -1) >= m.n) return; seen[m.id] = m.n; got(m) } catch {}
    })
  }
  net.up = () => cs.some((c) => c.connected)
  return net
}
