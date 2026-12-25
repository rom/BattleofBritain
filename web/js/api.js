// The JSON API of the game server. Every call fails softly: without a server
// answer the game can still be played, only the high scores are missing.
// The POST to /api/scores is also what the arcade launcher's bridge sees as
// "the round is over", so it is sent only when a run has really ended.
const url = (p) => new URL(p, document.baseURI).href;
async function call(p, body) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
  try {
    const r = await fetch(url(p), { signal: c.signal, cache: 'no-store', ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || r.statusText), { status: r.status });
    return j;
  } finally { clearTimeout(t); }
}
export const FALLBACK = { title: '', version: 'dev', defaultDifficulty: 'normal', scoresPerTable: 10, maxNameLength: 14, unlockAll: false, touchControls: 'auto', theme: 'command', graphics: 'auto', language: 'auto', music: true, sound: true, demoDelay: 45, coop: false, coopMaxPlayers: 4 };
export const getConfig = () => call('api/config').then((c) => ({ ...FALLBACK, ...c }), () => ({ ...FALLBACK }));
export const startRun = (difficulty, mode) => call('api/run', { difficulty, mode }).then((r) => r.token, () => '');
export const getScores = (difficulty = 'all', mode = 'all') => call(`api/scores?difficulty=${difficulty}&mode=${mode}`);
export const submitScore = (o) => call('api/scores', o);
export function coopSocket() { const u = new URL('api/coop', document.baseURI); u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'; return new WebSocket(u.href); }
