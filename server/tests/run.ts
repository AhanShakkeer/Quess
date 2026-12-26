/**
 * QUESS end-to-end test. Start the server first (npm run dev -w server), then run: npm test
 * It creates real accounts and plays real games between them over WebSockets.
 */
import { io as connect, Socket } from 'socket.io-client';

const BASE = process.env.TEST_URL || 'http://localhost:3000';
let failures = 0;
const ok = (cond: any, msg: string) => {
  if (cond) console.log('  \u2714', msg);
  else { console.log('  \u2718', msg); failures++; }
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class Player {
  cookie = '';
  socket!: Socket;
  me: any;
  constructor(public name: string) {}
  async api(method: string, path: string, body?: any) {
    const r = await fetch(BASE + '/api' + path, {
      method, headers: { 'content-type': 'application/json', cookie: this.cookie }, body: body ? JSON.stringify(body) : undefined,
    });
    const sc = r.headers.get('set-cookie');
    if (sc) this.cookie = sc.split(';')[0];
    return { status: r.status, data: await r.json().catch(() => null) };
  }
  async register() {
    const r = await this.api('POST', '/auth/register', { username: this.name, email: `${this.name}@test.quess`, password: 'password123' });
    this.me = r.data;
    this.socket = connect(BASE, { extraHeaders: { cookie: this.cookie }, transports: ['websocket'] });
    await new Promise((res) => this.socket.on('connect', () => res(null)));
    return r;
  }
  emit(ev: string, data?: any): Promise<any> {
    return new Promise((res) => this.socket.emit(ev, data, (r: any) => res(r)));
  }
  next(ev: string, timeout = 8000): Promise<any> {
    return new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('timeout waiting for ' + ev)), timeout);
      this.socket.once(ev, (d) => { clearTimeout(t); res(d); });
    });
  }
}

async function playMoves(gameId: string, white: Player, black: Player, ucis: string[]) {
  for (let i = 0; i < ucis.length; i++) {
    const p = i % 2 === 0 ? white : black;
    const r = await p.emit('game:move', { gameId, uci: ucis[i] });
    if (!r?.ok) throw new Error(`move ${ucis[i]} failed: ${r?.error}`);
  }
}

async function main() {
  const tag = Math.random().toString(36).slice(2, 6);
  const A = new Player('alice_' + tag), B = new Player('bob_' + tag), C = new Player('cara_' + tag);

  console.log('\n1. Accounts & authentication');
  const ra = await A.register();
  ok(ra.status === 200 && ra.data.username === A.name, 'register works');
  await B.register();
  await C.register();
  const dup = await new Player(A.name).api('POST', '/auth/register', { username: A.name, email: 'x' + tag + '@test.quess', password: 'password123' });
  ok(dup.status === 409, 'duplicate username rejected');
  const bad = await new Player('x').api('POST', '/auth/login', { login: A.name, password: 'wrong' });
  ok(bad.status === 401, 'wrong password rejected');
  const me = await A.api('GET', '/auth/me');
  ok(me.data?.ratings?.blitz?.rating === 1500, 'new player starts at 1500 blitz');

  console.log('\n2. Settings & themes are saved to the account');
  await A.api('PUT', '/auth/settings', { theme: 'orange', boardLight: '#ffffff', boardDark: '#123456' });
  const relog = new Player(A.name);
  const lr = await relog.api('POST', '/auth/login', { login: A.name, password: 'password123' });
  ok(lr.data?.settings?.theme === 'orange' && lr.data.settings.boardDark === '#123456', 'theme + board colours persist after logging in again');

  console.log('\n3. Lobby quick pairing + full game (checkmate) + ratings');
  A.socket.emit('lobby:join');
  const startA = A.next('game:start');
  const startB = B.next('game:start');
  await A.emit('seek:create', { initialTime: 180, increment: 2, rated: true, color: 'random' });
  const m = await B.emit('seek:create', { initialTime: 180, increment: 2, rated: true, color: 'random' });
  ok(m?.matched, 'two players with the same time control are paired');
  const { gameId } = await startA;
  await startB;
  const st = await A.emit('game:join', { gameId });
  await B.emit('game:join', { gameId });
  ok(st?.status === 'started' && st.perf === 'blitz', '3+2 game is blitz and started');
  const W = st.white.id === A.me.id ? A : B, Bk = W === A ? B : A;
  const wrong = await Bk.emit('game:move', { gameId, uci: 'e7e5' });
  ok(!wrong.ok, 'cannot move out of turn');
  const illegal = await W.emit('game:move', { gameId, uci: 'e2e5' });
  ok(!illegal.ok, 'illegal move rejected');
  const endP = W.next('game:end');
  await playMoves(gameId, W, Bk, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  const end = await endP;
  ok(end.status === 'mate' && end.winner === 'black', "fool's mate ends the game: black wins");
  ok(end.ratingDiff.black > 0 && end.ratingDiff.white < 0, `ratings updated (black ${end.ratingDiff.black}, white ${end.ratingDiff.white})`);
  const g = await A.api('GET', '/games/' + gameId);
  ok(g.data.moves.length === 4, 'game is saved with its moves');

  console.log('\n4. Rematch');
  const rem = A.next('game:rematch');
  W.socket.emit('game:rematch', { gameId });
  await sleep(200);
  Bk.socket.emit('game:rematch', { gameId });
  const { gameId: g2 } = await rem;
  const s2 = await A.emit('game:join', { gameId: g2 });
  await B.emit('game:join', { gameId: g2 });
  ok(s2.white.id === Bk.me.id, 'rematch swaps colours');

  console.log('\n5. Draw offer & resign');
  const W2 = s2.white.id === A.me.id ? A : B, B2 = W2 === A ? B : A;
  await playMoves(g2, W2, B2, ['e2e4', 'e7e5']);
  W2.socket.emit('game:draw', { gameId: g2 });
  const offered = await B2.next('game:state');
  ok(offered.drawOffer === 'white', 'draw offer is shown to the opponent');
  const drawEnd = A.next('game:end');
  B2.socket.emit('game:draw', { gameId: g2 });
  const de = await drawEnd;
  ok(de.status === 'draw' && de.endReason === 'agreement', 'draw by agreement');

  console.log('\n6. Challenge a friend with an invitation link');
  const ch = await A.api('POST', '/challenges', { initialTime: 600, increment: 0, rated: false, color: 'white' });
  ok(ch.data?.id, 'challenge link created: /challenge/' + ch.data?.id);
  const own = await A.api('POST', `/challenges/${ch.data.id}/accept`);
  ok(own.status === 400, 'cannot accept your own challenge');
  const acc = await C.api('POST', `/challenges/${ch.data.id}/accept`);
  ok(acc.data?.gameId, 'friend accepts the link and a game starts');
  const again = await B.api('POST', `/challenges/${ch.data.id}/accept`);
  ok(again.status === 400, 'a link can only be accepted once');
  const g3 = acc.data.gameId;
  await A.emit('game:join', { gameId: g3 });
  await C.emit('game:join', { gameId: g3 });
  const resignEnd = A.next('game:end');
  await playMoves(g3, A, C, ['d2d4', 'd7d5']);
  C.socket.emit('game:resign', { gameId: g3 });
  const re = await resignEnd;
  ok(re.winner === 'white' && re.endReason === 'resign', 'resign works');

  console.log('\n7. Chat with safety filter');
  const join = await A.emit('chat:join', { room: 'game:' + g3 });
  await C.emit('chat:join', { room: 'game:' + g3 });
  ok(join?.ok, 'players can join their game chat');
  const nonPlayer = await B.emit('chat:join', { room: 'game:' + g3 });
  ok(nonPlayer?.error, 'non-players cannot join a game chat');
  const msgP = C.next('chat:message');
  await A.emit('chat:send', { room: 'game:' + g3, text: 'good game you shit, visit www.spam.com' });
  const msg = await msgP;
  ok(!msg.text.includes('shit') && msg.text.includes('[link removed]'), `profanity & links filtered: "${msg.text}"`);
  for (let i = 0; i < 6; i++) await A.emit('chat:send', { room: 'game:' + g3, text: 'spam ' + i });
  const limited = await A.emit('chat:send', { room: 'game:' + g3, text: 'more' });
  ok(limited?.error, 'chat rate limit kicks in');

  console.log('\n8. Friends, follow, online status, block');
  await A.api('POST', '/friends/' + B.name);
  const inc = await B.api('GET', '/friends');
  ok(inc.data.incoming.some((u: any) => u.username === A.name), 'friend request received');
  await B.api('POST', `/friends/${A.name}/accept`);
  const fl = await A.api('GET', '/friends');
  ok(fl.data.friends.some((u: any) => u.username === B.name && u.online), 'friends list shows online status');
  await C.api('POST', '/follow/' + A.name);
  const prof = await C.api('GET', '/users/' + A.name);
  ok(prof.data.relation.following && prof.data.followers >= 1, 'follow works');
  ok(prof.data.totalGames >= 3 && prof.data.ratings.blitz, 'public profile shows games & ratings');
  await A.api('POST', '/block/' + C.name);
  const blockedCh = await C.api('POST', '/challenges', { initialTime: 300, increment: 0, username: A.name });
  ok(blockedCh.status === 403, 'blocked player cannot challenge you');

  console.log('\n9. Teams');
  const team = await A.api('POST', '/teams', { name: 'Knights ' + tag, description: 'Test team', open: true });
  ok(team.data?.slug, 'team created');
  await B.api('POST', `/teams/${team.data.slug}/join`);
  const tv = await A.api('GET', '/teams/' + team.data.slug);
  ok(tv.data.members.length === 2, 'player joins the team');

  console.log('\n10. Puzzles');
  const daily = await A.api('GET', '/puzzles/daily');
  ok(daily.data?.fen && daily.data.moves.length >= 2, 'daily puzzle available');
  const nx = await A.api('GET', '/puzzles/next?difficulty=easier');
  ok(nx.data?.rating < 1500, `next puzzle respects difficulty (rating ${nx.data?.rating})`);
  const pr = await A.api('POST', `/puzzles/${nx.data.id}/result`, { win: true });
  ok(pr.data.ratingDiff > 0, `puzzle rating goes up after solving (+${pr.data.ratingDiff})`);

  console.log('\n11. Swiss tournament (2 rounds, 2 players)');
  const sw = await A.api('POST', '/tournaments', { name: 'Swiss ' + tag, system: 'swiss', initialTime: 60, increment: 0, rated: true, startsInMinutes: 60, nbRounds: 2, roundInterval: 5 });
  ok(sw.data?.id, 'swiss tournament created');
  await B.api('POST', `/tournaments/${sw.data.id}/join`);
  A.socket.emit('tour:join', { id: sw.data.id });
  B.socket.emit('tour:join', { id: sw.data.id });
  for (let round = 1; round <= 2; round++) {
    const ga = A.next('game:start', 15000);
    if (round === 1) await A.api('POST', `/tournaments/${sw.data.id}/start`);
    const { gameId: tg } = await ga;
    const ts = await A.emit('game:join', { gameId: tg });
    await B.emit('game:join', { gameId: tg });
    const TW = ts.white.id === A.me.id ? A : B, TB = TW === A ? B : A;
    const e = A.next('game:end');
    await playMoves(tg, TW, TB, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    await e;
    ok(true, `round ${round} played`);
  }
  await sleep(2500);
  const swr = await A.api('GET', '/tournaments/' + sw.data.id);
  ok(swr.data.status === 'finished' && swr.data.standings.reduce((s: number, r: any) => s + r.score, 0) === 2 && swr.data.standings[0].tieBreak >= 0, `swiss finished after 2 rounds (winner ${swr.data.winner?.username})`);

  console.log('\n12. Arena tournament pairing');
  const ar = await A.api('POST', '/tournaments', { name: 'Arena ' + tag, system: 'arena', initialTime: 60, increment: 0, rated: false, startsInMinutes: 60, durationMin: 5 });
  await B.api('POST', `/tournaments/${ar.data.id}/join`);
  A.socket.emit('tour:join', { id: ar.data.id });
  B.socket.emit('tour:join', { id: ar.data.id });
  const ag = A.next('game:start', 15000);
  await A.api('POST', `/tournaments/${ar.data.id}/start`);
  const { gameId: ag1 } = await ag;
  const as = await A.emit('game:join', { gameId: ag1 });
  await B.emit('game:join', { gameId: ag1 });
  ok(as.tournamentSystem === 'arena', 'arena pairs waiting players automatically');
  const AW = as.white.id === A.me.id ? A : B, AB = AW === A ? B : A;
  AB.socket.emit('game:berserk', { gameId: ag1 });
  const bz = await AW.next('game:state');
  ok(bz.berserk[AB === A ? (as.white.id === A.me.id ? 'white' : 'black') : as.white.id === B.me.id ? 'white' : 'black'] && Math.min(bz.clocks.white, bz.clocks.black) === 30000, 'berserk halves the clock');
  const ae = A.next('game:end');
  await playMoves(ag1, AW, AB, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  await ae;
  await sleep(500);
  const arr = await A.api('GET', '/tournaments/' + ar.data.id);
  const winRow = arr.data.standings[0];
  ok(winRow.score === 2, `arena win = 2 points (berserk needs 7+ moves to add a bonus)`);

  console.log('\n13. Leaderboard, explorer, PGN');
  const lb = await A.api('GET', '/leaderboard?perf=blitz');
  ok(Array.isArray(lb.data) && lb.data.length >= 2, 'blitz leaderboard lists rated players');
  const ex = await A.api('GET', '/explorer?fen=' + encodeURIComponent('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'));
  ok(ex.data.opening?.name?.includes("King's Pawn") && ex.data.moves.length > 3, `explorer knows 1.e4 (${ex.data.opening?.name})`);
  const pgn = await fetch(`${BASE}/api/games/${gameId}/pgn`).then((r) => r.text());
  ok(pgn.includes('1. f3 e5 2. g4 Qh4#'), 'PGN export works');

  console.log('\n14. Clock: running out of time loses');
  const fc = await A.api('POST', '/challenges', { initialTime: 15, increment: 0, rated: false, color: 'white' });
  const fa = await B.api('POST', `/challenges/${fc.data.id}/accept`);
  await A.emit('game:join', { gameId: fa.data.gameId });
  await B.emit('game:join', { gameId: fa.data.gameId });
  await playMoves(fa.data.gameId, A, B, ['e2e4', 'e7e5']);
  const te = await A.next('game:end', 20000);
  ok(te.endReason === 'timeout' && te.winner === 'black', 'white flagged after 15 seconds, black wins on time');

  [A, B, C].forEach((p) => p.socket.close());
  console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed.');
  process.exit(failures ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
