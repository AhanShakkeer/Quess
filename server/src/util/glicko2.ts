/** Glicko-2 rating system (Mark Glickman), applied after each game. */
const TAU = 0.75;
const SCALE = 173.7178;
export interface Glicko { rating: number; rd: number; vol: number }

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export function glickoUpdate(p: Glicko, opp: Glicko, score: number): Glicko {
  const mu = (p.rating - 1500) / SCALE;
  const phi = p.rd / SCALE;
  const muj = (opp.rating - 1500) / SCALE;
  const phij = opp.rd / SCALE;
  const g = 1 / Math.sqrt(1 + (3 * phij * phij) / (Math.PI * Math.PI));
  const E = 1 / (1 + Math.exp(-g * (mu - muj)));
  const v = 1 / (g * g * E * (1 - E));
  const delta = v * g * (score - E);
  const a = Math.log(p.vol * p.vol);
  const f = (x: number) => {
    const ex = Math.exp(x);
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * Math.pow(phi * phi + v + ex, 2)) - (x - a) / (TAU * TAU);
  };
  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v);
  else {
    let k = 1;
    while (f(a - k * TAU) < 0 && k < 100) k++;
    B = a - k * TAU;
  }
  let fA = f(A), fB = f(B), it = 0;
  while (Math.abs(B - A) > 1e-6 && it++ < 100) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) { A = B; fA = fB; } else fA = fA / 2;
    B = C; fB = fC;
  }
  const vol = Math.exp(A / 2);
  const phiStar = Math.sqrt(phi * phi + vol * vol);
  const phiNew = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muNew = mu + phiNew * phiNew * g * (score - E);
  return {
    rating: clamp(muNew * SCALE + 1500, 400, 4000),
    rd: clamp(phiNew * SCALE, 45, 350),
    vol: clamp(vol, 0.03, 0.1),
  };
}
