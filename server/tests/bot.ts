/** Helper bot for manual UI testing: accepts the first open seek and plays random legal moves. */
import { io as connect } from 'socket.io-client';
import { Chess } from 'chess.js';
const BASE = 'http://localhost:3000';
const name = process.argv[2] || 'testbot';
let cookie = '';
async function api(path: string, body: any) {
  const r = await fetch(BASE + '/api' + path, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  return r.json();
}
let r = await api('/auth/login', { login: name, password: 'password123' });
if (r.error) r = await api('/auth/register', { username: name, email: `${name}@test.quess`, password: 'password123' });
const s = connect(BASE, { extraHeaders: { cookie }, transports: ['websocket'] });
s.on('connect', () => { console.log('bot connected', r.username); s.emit('lobby:join'); });
s.on('lobby:seeks', (list: any[]) => { const sk = list.find((x) => x.username !== r.username); if (sk) s.emit('seek:accept', { id: sk.id }, (a: any) => console.log('accept', a)); });
const play = (st: any) => {
  if (st.status !== 'started') return;
  const c = new Chess(st.initialFen || undefined); for (const m of st.moves) c.move(m);
  const my = st.white.id === r.id ? 'w' : 'b';
  if (c.turn() !== my) return;
  const ms = c.moves({ verbose: true }); const m = ms[Math.floor(Math.random() * ms.length)];
  setTimeout(() => s.emit('game:move', { gameId: st.id, uci: m.from + m.to + (m.promotion || '') }, () => {}), 800);
};
s.on('game:start', ({ gameId }: any) => { console.log('game', gameId); s.emit('game:join', { gameId }, (st: any) => play(st)); });
s.on('game:state', play);
s.on('game:move', play);
s.on('chat:message', (m: any) => console.log('chat', m.username, m.text));
