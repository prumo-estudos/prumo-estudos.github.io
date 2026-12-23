// Envia as notificações do Prumo pelo GitHub Actions, a cada 5 minutos.
// Precisa do segredo FIREBASE_SA: chave da conta de serviço do projeto prumo-estudos-d3703.
// Este repositório é público e os registros também: nunca escrever nomes de usuário ou de tarefas no console.
import { GoogleAuth } from 'google-auth-library';
import webpush from 'web-push';

const PROJ = 'prumo-estudos-d3703', DB = process.env.DB_URL || `https://${PROJ}-default-rtdb.firebaseio.com`;
let token = process.env.TEST_TOKEN || '';
if (!token) {
  const sa = JSON.parse(process.env.FIREBASE_SA);
  if (sa.project_id !== PROJ) { console.log('A chave FIREBASE_SA é de outro projeto. Gere a chave dentro do projeto do Prumo.'); process.exit(3); }
  const c = await new GoogleAuth({ credentials: sa, scopes: ['https://www.googleapis.com/auth/firebase.database', 'https://www.googleapis.com/auth/userinfo.email'] }).getClient();
  token = (await c.getAccessToken()).token;
}
const db = async (path, method = 'GET', body, q = '') => {
  const r = await fetch(`${DB}/${path}.json?${q}`, { method, headers: { Authorization: 'Bearer ' + token }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw Error('Banco: ' + r.status); return r.json();
};
const send = process.env.TEST_TOKEN ? async (s, b) => { console.log('TESTE', b); } : (s, b) => webpush.sendNotification(s, b, { TTL: 7200, urgency: 'high', timeout: 10000 });

// a chave privada fica em /srv, que as regras não deixam ninguém ler
let keys = await db('srv/vapid');
if (!keys?.privateKey) { keys = webpush.generateVAPIDKeys(); await db('srv/vapid', 'PUT', keys); }
console.log('Chave pública:', keys.publicKey);
webpush.setVapidDetails('https://prumo-estudos.github.io/', keys.publicKey, keys.privateKey);

const HOSTS = /^https:\/\/([\w-]+\.)*(fcm\.googleapis\.com|push\.apple\.com|notify\.windows\.com|push\.services\.mozilla\.com)\//;
const WINDOW = 30, SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const min = h => /^\d\d:\d\d$/.test(h || '') ? +h.slice(0, 2) * 60 + +h.slice(3) : null;
const add = (s, n) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const diff = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
const tag = s => `${SEM[new Date(s + 'T00:00:00Z').getUTCDay()]}, ${s.slice(8)}/${s.slice(5, 7)}`;
const pl = (n, a, b) => `${n} ${n === 1 ? a : b}`, clip = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s, arr = x => x ? Object.values(x) : [];
const TY = { prova: 'Prova', trabalho: 'Trabalho', seminario: 'Seminário' };

async function one(user) {
  const P = `u/${encodeURIComponent(user)}`, pub = await db(P + '/pub/vapid');
  if (pub?.k !== keys.publicKey) await db(P + '/pub/vapid', 'PUT', { id: 'vapid', k: keys.publicKey, u: Date.now() });
  const push = Object.entries(await db(P + '/push') || {}).filter(([, p]) => p && !p.del && typeof p.sub === 'string').slice(0, 8).map(([id, p]) => { try { return { id, sub: JSON.parse(p.sub) }; } catch { return null; } }).filter(p => p && HOSTS.test(p.sub?.endpoint || ''));
  if (!push.length) return 0;
  const nx = await db(P + '/nx/main'); if (!nx) return 0;
  const c = { morning: '07:30', evening: '20:00', ahead: '09:00', lead: 120, ...nx.c }, rem = c.rem ? [0, 1, 2, 3].map(i => c.rem[i]) : [], muted = new Set(arr(c.muted));
  let f; try { f = new Intl.DateTimeFormat('en-CA', { timeZone: nx.tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); } catch { return 0; }
  const p = Object.fromEntries(f.formatToParts(new Date()).map(x => [x.type, x.value])), today = `${p.year}-${p.month}-${p.day}`, now = +p.hour * 60 + +p.minute;
  const L = `srv/log/${encodeURIComponent(user)}`, log = await db(L) || {}, K = k => (today + '|' + k).replace(/[.#$/\[\]]/g, '_');
  const all = arr(nx.t).filter(t => t?.n && t.d && !muted.has(t.si)), rank = t => TY[t.y] ? 0 : t.h ? 1 : 2, order = (a, b) => rank(a) - rank(b) || (a.h || '99').localeCompare(b.h || '99');
  const line = t => clip([TY[t.y], t.s, t.h && 'às ' + t.h].filter(Boolean).join(', ') || 'Tarefa de estudo', 140);
  const day = all.filter(t => t.d === today).sort(order), late = all.filter(t => t.d < today && t.y !== 'prova' && t.y !== 'outro').sort((a, b) => a.d.localeCompare(b.d)), pend = [...day.filter(t => t.y !== 'outro' && t.y !== 'prova'), ...late];
  const out = [], due = (k, h) => { const m = min(h); return m !== null && now >= m && now - m <= WINDOW && !log[K(k)]; };
  const add1 = (k, t, title, body) => out.push({ k, d: { title: clip(title, 90), body, tag: k, id: t.i, date: t.d, pts: t.p || 0, user, badge: String(pend.length) } });
  if (due('morning', c.morning) && day.length) add1('morning', day[0], 'Hoje: ' + day[0].n, line(day[0]) + (day.length > 1 ? `\nMais ${pl(day.length - 1, 'item marcado', 'itens marcados')} para hoje` : '') + (late.length ? `\n${pl(late.length, 'pendente', 'pendentes')} de dias anteriores` : ''));
  rem.forEach((h, i) => { if (!due('r' + i, h) || !pend.length) return; const t = pend[(i + 1) % pend.length], lt = t.d < today; add1('r' + i, t, `${lt ? 'Atrasada' : 'Pendente'}: ${t.n}`, (lt ? `Era para ${tag(t.d)}` : line(t)) + (pend.length > 1 ? `\nMais ${pl(pend.length - 1, 'pendente', 'pendentes')}` : '')); });
  if (due('ahead', c.ahead)) all.filter(t => TY[t.y] && [1, 3].includes(diff(t.d, today))).forEach(t => { const n = diff(t.d, today); add1('ahead-' + t.i, t, `${n === 1 ? 'Falta 1 dia' : `Faltam ${n} dias`}: ${t.n}`, `${line(t)}\n${tag(t.d)}`); });
  // "ahead" só fecha quando todos saíram: cada tarefa tem o próprio registro
  const lead = +c.lead || 0; if (lead) day.filter(t => min(t.h) !== null).forEach(t => { const m = min(t.h); if (now >= m - lead && now < m && !log[K('ev-' + t.i + '-' + t.h)]) add1('ev-' + t.i + '-' + t.h, t, `Às ${t.h}: ${t.n}`, line(t)); });
  if (due('evening', c.evening)) { const l = all.filter(t => t.d === add(today, 1)).sort(order); if (l.length) add1('evening', l[0], 'Amanhã: ' + l[0].n, line(l[0]) + (l.length > 1 ? `\nMais ${pl(l.length - 1, 'item marcado', 'itens marcados')} para amanhã` : '')); }
  const go = out.filter(o => !log[K(o.k)]).slice(0, 6), up = {}, dead = new Set(); let n = 0;
  for (const o of go) { let ok = false; for (const s of push) { if (dead.has(s.id)) continue; try { await send(s.sub, JSON.stringify(o.d)); ok = true; n++; } catch (e) { if (e.statusCode === 404 || e.statusCode === 410) dead.add(s.id); else console.log('Falha no envio:', e.statusCode || 'rede'); } } if (ok) up[K(o.k)] = 1; }
  for (const k in log) if (k.slice(0, 10) < add(today, -3)) up[k] = null;
  if (Object.keys(up).length) await db(L, 'PATCH', up);
  for (const id of dead) await db(`${P}/push/${encodeURIComponent(id)}`, 'PUT', { id, del: 1, u: Date.now() });
  return n;
}
let sent = 0, bad = 0; const users = Object.keys(await db('u', 'GET', undefined, 'shallow=true') || {}).filter(u => /^[a-z0-9_-]{3,30}$/.test(u));
for (let i = 0; i < users.length; i += 10) for (const r of await Promise.allSettled(users.slice(i, i + 10).map(one))) r.status === 'fulfilled' ? sent += r.value : bad++;
console.log(`${users.length} usuário(s), ${sent} aviso(s) enviado(s), ${bad} falha(s).`);
