/** Chat safety: profanity masking, link removal, length limit and rate limiting. */
const BAD_WORDS = [
  'fuck', 'fucking', 'shit', 'bitch', 'cunt', 'nigger', 'nigga', 'faggot', 'fag', 'retard', 'whore', 'slut',
  'asshole', 'bastard', 'dick', 'pussy', 'kys', 'kill yourself', 'motherfucker', 'wanker', 'twat',
];
const badRe = new RegExp(`\\b(${BAD_WORDS.map((w) => w.replace(/ /g, '\\s+')).join('|')})\\b`, 'gi');
const linkRe = /(https?:\/\/|www\.)\S+|\b\S+\.(com|net|org|io|gg|ru|xyz|me|tv)\b\S*/gi;

export function cleanChat(text: string): string | null {
  let t = String(text || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 140);
  if (!t) return null;
  t = t.replace(badRe, (m) => '*'.repeat(m.length));
  t = t.replace(linkRe, '[link removed]');
  return t;
}

const buckets = new Map<string, number[]>();
/** Max 5 messages per 10 seconds per user. */
export function chatRateOk(userId: string): boolean {
  const now = Date.now();
  const arr = (buckets.get(userId) || []).filter((t) => now - t < 10_000);
  if (arr.length >= 5) { buckets.set(userId, arr); return false; }
  arr.push(now);
  buckets.set(userId, arr);
  return true;
}
