import { prisma } from '../db.js';
import { glickoUpdate } from '../util/glicko2.js';

export async function getRating(userId: string, perf: string) {
  return prisma.rating.upsert({
    where: { userId_perf: { userId, perf } },
    update: {},
    create: { userId, perf },
  });
}

/** Update both players' ratings after a rated game. score is from white's perspective (1, 0.5, 0). */
export async function applyGameRatings(whiteId: string, blackId: string, perf: string, whiteScore: number) {
  const [w, b] = await Promise.all([getRating(whiteId, perf), getRating(blackId, perf)]);
  const nw = glickoUpdate(w, b, whiteScore);
  const nb = glickoUpdate(b, w, 1 - whiteScore);
  const res = (s: number) => (s === 1 ? 'wins' : s === 0 ? 'losses' : 'draws');
  await prisma.$transaction([
    prisma.rating.update({
      where: { id: w.id },
      data: { rating: nw.rating, rd: nw.rd, vol: nw.vol, games: { increment: 1 }, [res(whiteScore)]: { increment: 1 } },
    }),
    prisma.rating.update({
      where: { id: b.id },
      data: { rating: nb.rating, rd: nb.rd, vol: nb.vol, games: { increment: 1 }, [res(1 - whiteScore)]: { increment: 1 } },
    }),
    prisma.ratingHistory.create({ data: { userId: whiteId, perf, rating: Math.round(nw.rating) } }),
    prisma.ratingHistory.create({ data: { userId: blackId, perf, rating: Math.round(nb.rating) } }),
  ]);
  return {
    whiteDiff: Math.round(nw.rating) - Math.round(w.rating),
    blackDiff: Math.round(nb.rating) - Math.round(b.rating),
  };
}

/** Casual games still count toward win/loss statistics but not the rating. */
export async function applyCasualStats(whiteId: string, blackId: string, perf: string, whiteScore: number) {
  const res = (s: number) => (s === 1 ? 'wins' : s === 0 ? 'losses' : 'draws');
  await Promise.all([getRating(whiteId, perf), getRating(blackId, perf)]);
  await prisma.$transaction([
    prisma.rating.update({ where: { userId_perf: { userId: whiteId, perf } }, data: { [res(whiteScore)]: { increment: 1 } } }),
    prisma.rating.update({ where: { userId_perf: { userId: blackId, perf } }, data: { [res(1 - whiteScore)]: { increment: 1 } } }),
  ]);
}
