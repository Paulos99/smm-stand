// SMM stand API: login, events, feedback, points, contest, AI (YandexGPT), dashboard.
// Test sandbox only. No prod data. Storage: YDB Document API (DynamoDB-compatible) or in-memory for local dev.
import http from 'node:http';
import crypto from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createSpeech, VOICE_RATE, VOICE_MAX_S } from './speech.mjs';
import { FILES, FILE_CHUNK, fileSig } from './game.mjs';
const { parseGame, extractJson } = await import(existsSync(new URL('./game-parse.mjs', import.meta.url)) ? './game-parse.mjs' : '../web/js/formats/_game-parse.js');
const CONTENT = JSON.parse(readFileSync(new URL('./content/content.json', import.meta.url)));
CONTENT.lectures = JSON.parse(readFileSync(new URL('./content/lectures.json', import.meta.url)));

const PORT = +process.env.PORT || 8080;
const FOLDER = process.env.YC_FOLDER_ID || '';
// main model: Alice AI LLM Flash; GPT_FALLBACK is tried only when the main model errors (set it empty to switch the fallback off)
const MODEL = process.env.GPT_MODEL || 'aliceai-llm-flash/latest';
const FALLBACK = process.env.GPT_FALLBACK ?? 'yandexgpt-lite/latest';
const ORIGINS = (process.env.ALLOWED_ORIGINS || 'https://paulos99.github.io').split(/[;,]/);
const AI_PER_USER_DAY = +process.env.AI_PER_USER_DAY || 40;
const AI_GLOBAL_DAY = +process.env.AI_GLOBAL_DAY || 2000;
// testing period: teachers (and extra keys listed in AI_EXEMPT_KEYS) skip the per-user and per-IP limits; the global cap still applies
const AI_EXEMPT_KEYS = String(process.env.AI_EXEMPT_KEYS || '').split(',').map(x => x.trim()).filter(Boolean);
const aiExempt = u => !!u && (u.role === 'teacher' || AI_EXEMPT_KEYS.includes(u.key));
const SESSION_MS = 30 * 24 * 3600e3;
const AI_PER_IP_DAY = +process.env.AI_PER_IP_DAY || 80;
const GUEST_PER_IP_HOUR = +process.env.GUEST_PER_IP_HOUR || 30;
// School hand-off: smmorbita.ru signs a 60 s Ed25519 pass; here only the PUBLIC key lives (it cannot mint passes).
const HANDOFF_PUB = process.env.GAME_HANDOFF_PUB ? crypto.createPublicKey({ key: Buffer.from(process.env.GAME_HANDOFF_PUB, 'base64'), format: 'der', type: 'spki' }) : null;
const SCHOOL_LOGIN_URL = 'https://smmorbita.ru/admin.html';
function verifyPass(pass) {
  const bad = () => Object.assign(new Error('Пропуск из школы не подошёл. Откройте игру ещё раз кнопкой «Играть» в кабинете школы.'), { code: 401 });
  if (!HANDOFF_PUB) throw Object.assign(new Error('Вход через школу временно недоступен'), { code: 503 });
  const m = String(pass || '').match(/^([A-Za-z0-9_-]{20,1200})\.([A-Za-z0-9_-]{80,90})$/); if (!m) throw bad();
  if (!crypto.verify(null, Buffer.from(m[1]), HANDOFF_PUB, Buffer.from(m[2], 'base64url'))) throw bad();
  let p; try { p = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')); } catch { throw bad(); }
  const now = Math.floor(Date.now() / 1000);
  if (p.v !== 1 || p.iss !== 'smmorbita.ru' || p.aud !== 'smm-game' || !/^[a-f0-9]{32}$/.test(p.sub || '') || !/^[\w-]{16,40}$/.test(p.jti || '')) throw bad();
  if (!(p.exp >= now) || !(p.iat <= now + 30) || p.exp - p.iat > 120) throw Object.assign(new Error('Пропуск устарел. Нажмите «Играть» в кабинете школы ещё раз.'), { code: 401 });
  if (!['teacher', 'student'].includes(p.role)) throw bad();
  return { sub: p.sub, name: cleanName(p.name) || 'Агент', role: p.role, jti: p.jti, exp: p.exp };
}

// ---------- storage ----------
let db;
async function initDB() {
  if (!process.env.YDB_DOCAPI_ENDPOINT) { db = memDB(); return; }
  const { docapi } = await import('./docapi.mjs');
  db = docapi({ endpoint: process.env.YDB_DOCAPI_ENDPOINT, accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY });
}
const SEED = process.env.STAND_MEM_SEED && !process.env.YDB_DOCAPI_ENDPOINT ? JSON.parse(readFileSync(process.env.STAND_MEM_SEED, 'utf8')) : null; // local tests only: a starting game profile
function memDB() {
  const T = {}; const tb = t => (T[t] ||= new Map()); const k = key => JSON.stringify(Object.values(key));
  return {
    get: async (t, key) => tb(t).get(k(key)) || (SEED && t === 'stand_kv' && /^g:school\|/.test(key.k) ? structuredClone({ ...SEED, k: key.k }) : null),
    put: async (t, item) => { const pk = { stand_sessions: 'token_hash', stand_events: 'id', stand_feedback: 'id', stand_kv: 'k' }[t]; tb(t).set(JSON.stringify([item[pk]]), structuredClone(item)); },
    del: async (t, key) => tb(t).delete(k(key)),
    incr: async (t, key, f, by = 1) => { const cur = tb(t).get(k(key)) || { ...key }; cur[f] = (cur[f] || 0) + by; tb(t).set(k(key), cur); return cur[f]; },
    scan: async t => [...tb(t).values()],
  };
}

// ---------- helpers ----------
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const id = () => Date.now().toString(36) + crypto.randomBytes(5).toString('hex');
const mskDay = (t = Date.now()) => new Date(t + 3 * 3600e3).toISOString().slice(0, 10);
const clip = (s, n) => String(s ?? '').slice(0, n);
const cleanName = s => clip(String(s || '').replace(/\s+/g, ' ').trim(), 40);
function send(res, code, body, origin) {
  const h = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', vary: 'Origin' };
  if (origin && ORIGINS.includes(origin)) Object.assign(h, { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'content-type,x-stand-token,x-stand-tester', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-max-age': '600' });
  res.writeHead(code, h); res.end(JSON.stringify(body));
}
async function readRaw(req, max) { const parts = []; let n = 0; for await (const ch of req) { n += ch.length; if (n > max) throw Object.assign(new Error('Голосовое длиннее минуты'), { code: 413 }); parts.push(ch); } return Buffer.concat(parts); }
async function readBody(req) { let b = ''; for await (const ch of req) { b += ch; if (b.length > 200000) throw Object.assign(new Error('too big'), { code: 413 }); } return b ? JSON.parse(b) : {}; }
async function auth(req) {
  const tok = req.headers['x-stand-token']; if (!tok || tok.length !== 64) return null;
  const s = await db.get('stand_sessions', { token_hash: sha(tok) });
  if (!s || s.expires_at < Date.now()) return null;
  // Only school sessions are valid now. Old name-only (guest) and stand-password sessions are refused; their data stays archived.
  if (!s.school || !/^[a-f0-9]{32}$/.test(s.sub || '')) return null;
  const name = cleanName(s.name) || 'Агент';
  return { login: 'school', role: s.role === 'teacher' ? 'teacher' : 'student', accName: name, tester: name, key: `school|${s.sub}`, school: true };
}

const LEVELS = [[0, 'Стажёр'], [60, 'Джун'], [180, 'СММщик'], [400, 'СММ-агент'], [800, 'Агент 007']];
const level = p => LEVELS.filter(([n]) => p >= n).pop()[1];
async function getUser(u) { return (await db.get('stand_kv', { k: 'u:' + u.key })) || { k: 'u:' + u.key, login: u.login, name: u.tester, points: 0, stickers: [], streak: { last: '', count: 0 }, done: {} }; }

// ---------- AI ----------
let tokCache = { t: '', exp: 0 };
async function iamToken() {
  if (process.env.YC_IAM_TOKEN) return process.env.YC_IAM_TOKEN;
  if (tokCache.exp > Date.now() + 60e3) return tokCache.t;
  const r = await fetch('http://169.254.169.254/computeMetadata/v1/instance/service-accounts/default/token', { headers: { 'Metadata-Flavor': 'Google' } });
  const j = await r.json(); tokCache = { t: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 }; return tokCache.t;
}
async function gpt(system, messages, opts = {}) {
  try { return await gptOnce(MODEL, system, messages, opts); }
  catch (e) { if (!FALLBACK || FALLBACK === MODEL) throw e; console.error('main model failed, fallback:', String(e.message).slice(0, 160)); return gptOnce(FALLBACK, system, messages, opts); }
}
async function gptOnce(model, system, messages, { temperature = 0.6, maxTokens = 700 } = {}) {
  const body = { modelUri: `gpt://${FOLDER}/${model}`, completionOptions: { stream: false, temperature, maxTokens: String(maxTokens) },
    messages: [{ role: 'system', text: system }, ...messages.map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', text: clip(m.text, 3000) }))] };
  let r, j; // network errors, timeouts and non-JSON answers are «AI did not answer» (502), never a bare 500
  try { r = await fetch('https://llm.api.cloud.yandex.net/foundationModels/v1/completion', { method: 'POST', headers: { authorization: 'Bearer ' + await iamToken(), 'x-folder-id': FOLDER, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(25000) }); j = await r.json(); }
  catch (e) { throw Object.assign(new Error('ai net ' + (e.name || '') + ' ' + String(e.message || '').slice(0, 120)), { code: 502 }); }
  if (!r.ok || !j?.result?.alternatives?.[0]) throw Object.assign(new Error('ai ' + r.status + ' ' + JSON.stringify(j).slice(0, 200)), { code: 502 });
  const us = j.result.usage || {};
  return { text: j.result.alternatives[0].message.text, tokens: +us.totalTokens || 0, inTok: +us.inputTextTokens || 0, outTok: +us.completionTokens || 0, model: model.split('/')[0] };
}
async function aiCount(u, ip) {
  const d = mskDay();
  const mine = await db.incr('stand_kv', { k: `ai:${u.key}:${d}` }, 'n');
  const byIp = await db.incr('stand_kv', { k: `aiip:${sha(ip).slice(0, 16)}:${d}` }, 'n');
  const all = await db.incr('stand_kv', { k: `ai:all:${d}` }, 'n');
  if (aiExempt(u)) { if (all > AI_GLOBAL_DAY) throw Object.assign(new Error('Общий дневной лимит ИИ на стенде исчерпан. Завтра снова можно.'), { code: 429 }); return { mine: 0, all, exempt: true }; }
  if (byIp > AI_PER_IP_DAY) throw Object.assign(new Error('С этого интернета сегодня уже много ИИ-запросов. Завтра снова можно.'), { code: 429 });
  if (mine > AI_PER_USER_DAY) throw Object.assign(new Error(`На сегодня лимит ИИ исчерпан (${AI_PER_USER_DAY} запросов). Завтра снова можно.`), { code: 429 });
  if (all > AI_GLOBAL_DAY) throw Object.assign(new Error('Общий дневной лимит ИИ на стенде исчерпан. Завтра снова можно.'), { code: 429 });
  return { mine, all };
}
const PROMPTS = {
  client: v => `Ты играешь роль заказчика, который пришёл к СММ-специалисту. Ты владелец небольшой кофейни «Зерно» в Иванове, хочешь больше гостей в будни с 14 до 17. Бюджет 30 тысяч в месяц, есть сообщество ВК на 900 подписчиков, постов мало. Ученик задаёт тебе вопросы, чтобы заполнить бриф. Отвечай коротко, 1–3 предложения, по-русски, от первого лица, как живой человек, не как ассистент. Не подсказывай ученику, какие вопросы задавать. Не выходи из роли. ${v === 'B' ? 'Ты сложный клиент: торопишься, сомневаешься, что соцсети вообще работают, отвечаешь уклончиво на расплывчатые вопросы и раскрываешь детали только на точные вопросы. Иногда споришь о цене.' : 'Ты дружелюбный и открытый клиент, охотно рассказываешь детали, но только то, о чём спросили.'}`,
  client_eval: () => `Ты опытный наставник СММ-школы. Тебе дан диалог ученика с заказчиком (кофейня). Оцени, насколько хорошо ученик собрал бриф. Проверь, спросил ли он про: цель и измеримый результат, целевую аудиторию, продукт и отличия, бюджет и сроки, текущие площадки и цифры, конкурентов, ограничения и согласования. Ответ строго в формате:\nОценка: N/10\nЧто получилось: 1–3 пункта\nЧто упущено: 1–3 пункта\nСовет на следующий раз: одно предложение.\nПиши просто и по-доброму, обращайся на «ты».`,
  post: v => v === 'B'
    ? `Ты строгий редактор СММ-агентства. Ученик прислал текст поста. Дай разбор строго в формате:\nОценка: N/10\nЗаголовок и первая строка: ...\nПольза для читателя: ...\nПризыв к действию: ...\nГлавная ошибка: ...\nИсправь одно предложение: «было» → «стало».\nКоротко, без воды, по-русски.`
    : `Ты добрый наставник СММ-школы. Ученик прислал текст поста. Сначала похвали одну конкретную сильную сторону. Потом дай два простых совета, как сделать пост лучше: про первую строку, пользу или призыв к действию. В конце предложи улучшенную первую строку. Пиши тепло, на «ты», коротко, по-русски, без оценок в баллах.`,
  game: v => `Ты методист СММ-школы. По тексту урока составь ${v === 'B' ? '6 утверждений для игры «Правда или миф». Примерно половина правда, половина миф. Поле truth: true, если утверждение верно, false, если это миф. Пояснение why должно совпадать с truth.' : '5 вопросов викторины. У каждого 3 варианта ответа и ровно один верный. Не ставь буквы и цифры перед вариантами. В поле correct скопируй дословно текст верного варианта из options. Пояснение why должно объяснять именно этот вариант.'} Используй только факты из текста. Ответь ТОЛЬКО JSON без пояснений и без markdown в формате: ${v === 'B' ? '{"items":[{"q":"утверждение","truth":true,"why":"короткое объяснение"}]}' : '{"items":[{"q":"вопрос","options":["первый вариант","второй вариант","третий вариант"],"correct":"второй вариант","why":"короткое объяснение"}]}'}`,
};

// ---------- routes ----------
const routes = {
  'GET /api/health': async () => ({ ok: true, at: Date.now() }),
  'POST /api/school-login': async (req, body, u, res, ip) => {
    const rk = 'rls:' + sha(ip).slice(0, 16) + ':' + Math.floor(Date.now() / 900e3);
    if ((await db.incr('stand_kv', { k: rk }, 'n')) > 40) throw Object.assign(new Error('Слишком много входов подряд, подождите 15 минут'), { code: 429 });
    const p = verifyPass(body.pass);
    const jk = { k: 'hj:' + sha(p.jti).slice(0, 32) }; // one-time: a pass that was already used is refused
    if (await db.get('stand_kv', jk)) throw Object.assign(new Error('Этот пропуск уже использован. Нажмите «Играть» в кабинете школы ещё раз.'), { code: 401 });
    await db.put('stand_kv', { ...jk, at: Date.now(), ttl: p.exp + 3600 });
    const old = req.headers['x-stand-token']; if (old && old.length === 64) { try { await db.del('stand_sessions', { token_hash: sha(old) }); } catch {} }
    const token = crypto.randomBytes(32).toString('hex');
    await db.put('stand_sessions', { token_hash: sha(token), login: 'school', school: true, sub: p.sub, name: p.name, role: p.role, expires_at: Date.now() + SESSION_MS, ttl: Math.ceil((Date.now() + SESSION_MS) / 1000) });
    return { token, login: 'school', name: p.name, role: p.role };
  },
  'POST /api/login': async () => { throw Object.assign(new Error('Вход по паролю стенда отключён. Войдите через школу: ' + SCHOOL_LOGIN_URL), { code: 410 }); },

  'POST /api/guest': async () => { throw Object.assign(new Error('Вход по имени отключён. Войдите через школу: ' + SCHOOL_LOGIN_URL), { code: 410 }); },

  'POST /api/logout': async (req) => { const t = req.headers['x-stand-token']; if (t) await db.del('stand_sessions', { token_hash: sha(t) }); return { ok: true }; },
  'GET /api/content': async () => CONTENT,
  'GET /api/me': async (req, b, u) => { const s = await getUser(u); return { login: u.login, role: u.role, name: u.accName, tester: u.tester, points: s.points, level: level(s.points), stickers: s.stickers, streak: s.streak, done: s.done }; },
  'POST /api/events': async (req, body, u) => {
    const list = (body.events || []).slice(0, 50);
    for (const e of list) await db.put('stand_events', { id: id(), login: u.login, tester: u.tester, fmt: clip(e.fmt, 30), variant: clip(e.variant, 4), type: clip(e.type, 20), step: clip(e.step, 40), ms: Math.min(+e.ms || 0, 3600e3), sid: clip(e.sid, 24), at: +e.at || Date.now(), dev: clip(e.dev, 8) });
    return { ok: true, n: list.length };
  },
  'POST /api/feedback': async (req, body, u) => {
    const name = u.accName; // name comes from the school account, not from the form
    const rating = Math.max(1, Math.min(5, +body.rating | 0)); if (!body.rating) throw Object.assign(new Error('Поставьте оценку'), { code: 400 });
    await db.put('stand_feedback', { id: id(), login: u.login, name, fmt: clip(body.fmt, 30), variant: clip(body.variant, 4), title: clip(body.title, 90), rating, ease: clip(body.ease, 10), comment: clip(body.comment, 1500), at: Date.now() });
    return { ok: true };
  },
  'POST /api/points': async (req, body, u) => {
    const s = await getUser(u); s.name = u.tester;
    const delta = Math.max(0, Math.min(60, +body.delta | 0)); s.points += delta;
    const fmt = clip(body.fmt, 30); if (body.complete) s.done[fmt] = (s.done[fmt] || 0) + 1;
    const newSt = [];
    for (const st of [].concat(body.sticker || [])) if (st && !s.stickers.includes(st)) { s.stickers.push(clip(st, 30)); newSt.push(st); }
    if (fmt === 'daily' && body.complete) { const d = mskDay(), y = mskDay(Date.now() - 864e5); if (s.streak.last !== d) { s.streak = { last: d, count: s.streak.last === y ? s.streak.count + 1 : 1 }; } if (s.streak.count >= 3 && !s.stickers.includes('streak3')) { s.stickers.push('streak3'); newSt.push('streak3'); } }
    if (Object.keys(s.done).length >= 5 && !s.stickers.includes('explorer')) { s.stickers.push('explorer'); newSt.push('explorer'); }
    s.updated = Date.now(); await db.put('stand_kv', s);
    return { points: s.points, level: level(s.points), stickers: s.stickers, newStickers: newSt, streak: s.streak };
  },
  'GET /api/leaderboard': async () => {
    const all = (await db.scan('stand_kv')).filter(x => x.k?.startsWith('u:'));
    return { items: all.map(x => ({ name: x.name, points: x.points, level: level(x.points), stickers: (x.stickers || []).length, week: (x.updated || 0) > Date.now() - 7 * 864e5 })).sort((a, b) => b.points - a.points).slice(0, 30) };
  },
  'GET /api/contest': async (req, b, u) => {
    const items = (await db.scan('stand_kv')).filter(x => x.k?.startsWith('c:'));
    const mine = items.find(x => x.owner === u.key);
    return { role: u.role, submitted: !!mine, items: items.map(x => ({ id: x.k.slice(2), variant: x.variant, name: x.name, text: x.text, votes: (x.voters || []).length, voted: (x.voters || []).includes(u.key), mine: x.owner === u.key, winner: !!x.winner, judgeNote: x.judgeNote || '', at: x.at })).sort((a, b) => b.at - a.at) };
  },
  'POST /api/contest/submit': async (req, body, u) => {
    const text = clip(body.text, 3000).trim(); if (text.length < 40) throw Object.assign(new Error('Напишите хотя бы пару предложений'), { code: 400 });
    const items = (await db.scan('stand_kv')).filter(x => x.k?.startsWith('c:'));
    const mine = items.find(x => x.owner === u.key && x.variant === body.variant);
    const it = mine || { k: 'c:' + id(), owner: u.key, voters: [], at: Date.now() };
    Object.assign(it, { name: u.tester, text, variant: clip(body.variant, 4) }); await db.put('stand_kv', it); return { ok: true };
  },
  'POST /api/contest/vote': async (req, body, u) => {
    const it = await db.get('stand_kv', { k: 'c:' + clip(body.id, 40) }); if (!it) throw Object.assign(new Error('Нет такой работы'), { code: 404 });
    if (it.owner === u.key) throw Object.assign(new Error('За свою работу голосовать нельзя'), { code: 400 });
    it.voters ||= []; if (!it.voters.includes(u.key)) it.voters.push(u.key); await db.put('stand_kv', it); return { ok: true };
  },
  'POST /api/contest/judge': async (req, body, u) => {
    if (u.role !== 'teacher') throw Object.assign(new Error('Только для учителя'), { code: 403 });
    const it = await db.get('stand_kv', { k: 'c:' + clip(body.id, 40) }); if (!it) throw Object.assign(new Error('Нет такой работы'), { code: 404 });
    it.winner = !!body.winner; it.judgeNote = clip(body.note, 500); await db.put('stand_kv', it); return { ok: true };
  },
  'POST /api/ai': async (req, body, u, res, ip) => {
    const mode = body.mode; if (!PROMPTS[mode]) throw Object.assign(new Error('bad mode'), { code: 400 });
    if (mode === 'game' && u.role !== 'teacher') throw Object.assign(new Error('Только для учителя'), { code: 403 });
    const d = mskDay();
    const { mine, all } = await aiCount(u, ip);
    if (all > AI_GLOBAL_DAY) throw Object.assign(new Error('Общий дневной лимит ИИ на стенде исчерпан. Завтра снова можно.'), { code: 429 });
    const v = body.variant === 'B' ? 'B' : 'A';
    let msgs = (body.messages || []).slice(-24);
    if (mode === 'post' || mode === 'game') msgs = [{ role: 'user', text: clip(body.text, mode === 'game' ? 6000 : 2500) }];
    if (mode === 'client_eval') msgs = [{ role: 'user', text: (body.messages || []).map(m => (m.role === 'assistant' ? 'Заказчик: ' : 'Ученик: ') + clip(m.text, 600)).join('\n').slice(0, 8000) }];
    if (!msgs.length) msgs = [{ role: 'user', text: 'Здравствуйте!' }];
    if (mode === 'game') { // validate and retry once with a stricter reminder
      let last;
      for (let attempt = 0; attempt < 2; attempt++) {
        const sys = PROMPTS.game(v) + (attempt ? ' ВАЖНО: прошлый ответ был не в формате. Верни только один JSON-объект с полем items, без текста до и после.' : '');
        const r = await gptCounted(sys, msgs, { temperature: attempt ? 0.1 : 0.3, maxTokens: 2000 });
        try { const items = parseGame(r.text, v); if (items.length >= 3) return { items, left: AI_PER_USER_DAY - mine, attempts: attempt + 1 }; last = 'few items ' + items.length; } catch (e) { last = e.message; }
        console.error('game parse failed', attempt + 1, last, r.text.slice(0, 300));
      }
      throw Object.assign(new Error('ИИ ответил не в том формате два раза подряд. Нажмите «Собрать игру» ещё раз.'), { code: 422 });
    }
    const r = await gptCounted(PROMPTS[mode](v), msgs, { temperature: 0.6, maxTokens: 600 });
    return { text: r.text, left: AI_PER_USER_DAY - mine };
  },
  'GET /api/dashboard': async (req, b, u) => {
    if (u.role !== 'teacher') throw Object.assign(new Error('Статистика открыта в роли «Учитель»'), { code: 403 });
    const [events, feedback, kv] = await Promise.all([db.scan('stand_events'), db.scan('stand_feedback'), db.scan('stand_kv')]);
    const ai = kv.filter(x => /^ai:all:|^aitok:/.test(x.k)).map(x => ({ k: x.k, n: x.n }));
    return { events: events.map(({ login, ...e }) => e), feedback, ai, game: await gameProfiles(kv) };
  },
};

const { gameRoutes, gameProfiles, gameImage } = await import('./game.mjs');
const SLIDES = (() => { try { return JSON.parse(readFileSync(new URL('./game-slides/slides.json', import.meta.url), 'utf8')); } catch { return {}; } })();
await initDB();
const gptCounted = async (...a) => { const r = await gpt(...a); const d = mskDay(); await db.incr('stand_kv', { k: `aitok:${d}` }, 'n', r.tokens);
  await db.incr('stand_kv', { k: `aitokin:${r.model}:${d}` }, 'n', r.inTok); await db.incr('stand_kv', { k: `aitokout:${r.model}:${d}` }, 'n', r.outTok); return r; };
const speech = createSpeech({ iamToken, folder: FOLDER });
Object.assign(routes, gameRoutes({ db, gpt: gptCounted, clip, extractJson, speech, VOICE_RATE, VOICE_MAX_S, aiExempt, aiQuota: async (u, ip) => AI_PER_USER_DAY - (await aiCount(u, ip)).mine }));
http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (req.method === 'OPTIONS') return send(res, 204, {}, origin);
  const path = req.url.split('?')[0];
  if (req.method === 'GET' && path.startsWith('/api/game/img/')) {
    const im = await gameImage(db, path).catch(() => null);
    if (!im) { res.writeHead(404, { 'cache-control': 'no-store' }); return res.end(); }
    res.writeHead(200, { 'content-type': im.type, 'content-length': im.buf.length, 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*' }); return res.end(im.buf);
  }
  if (req.method === 'GET' && path.startsWith('/api/game/f/')) { // lesson files: link signed for a signed-in player, valid FILE_TTL
    const m = path.match(/^\/api\/game\/f\/([1-6])\/([a-z0-9]{1,14})\/(t|p(\d{1,3})|d(\d{1,2}))$/); const q = new URL(req.url, 'http://x').searchParams;
    const f = m && FILES[m[1]]?.files.find(x => x.id === m[2]); const e = +q.get('e') || 0; const sig = String(q.get('s') || '');
    if (!f) return send(res, 404, { error: 'Файл не найден' }, origin);
    const good = fileSig(m[1], m[2], e); if (e < Date.now() / 1000 || sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return send(res, 403, { error: 'Ссылка устарела, откройте брифинг заново' }, origin);
    let buf, type = 'image/webp', extra = {};
    try {
      if (m[3] === 't') buf = await readFile(new URL(`./game-files/${m[1]}/${m[2]}/t.webp`, import.meta.url));
      else if (m[4]) { const n = +m[4]; if (n < 1 || n > f.pages) throw 0; buf = await readFile(new URL(f.slides ? `./game-slides/${m[1]}/${String(n).padStart(2, '0')}.webp` : `./game-files/${m[1]}/${m[2]}/${String(n).padStart(2, '0')}.webp`, import.meta.url)); }
      else { const k = +m[5]; if (k * FILE_CHUNK >= f.bytes) throw 0; const all = await readFile(new URL(`./game-files/${m[1]}/${m[2]}.${f.format.toLowerCase()}`, import.meta.url)); buf = all.subarray(k * FILE_CHUNK, (k + 1) * FILE_CHUNK); type = 'application/octet-stream'; extra = { 'x-total': f.bytes }; }
    } catch { return send(res, 404, { error: 'Файл не найден' }, origin); }
    const h = { 'content-type': type, 'content-length': buf.length, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff', vary: 'Origin', ...extra };
    if (origin) Object.assign(h, { 'access-control-allow-origin': origin, 'access-control-expose-headers': 'x-total' });
    res.writeHead(200, h); return res.end(buf);
  }
  if (req.method === 'GET' && path.startsWith('/api/game/slide/')) { // lesson slides: paid content, signed-in players only
    if (origin && !ORIGINS.includes(origin)) return send(res, 403, { error: 'origin' }, origin);
    const m = path.match(/^\/api\/game\/slide\/([1-6])\/(\d{1,3})(t?)$/); const n = m ? +m[2] : 0;
    if (!m || !SLIDES[m[1]] || n < 1 || n > SLIDES[m[1]].length) return send(res, 404, { error: 'Слайд не найден' }, origin);
    const u = await auth(req).catch(() => null); if (!u) return send(res, 401, { error: 'Войдите снова' }, origin);
    let buf; try { buf = await readFile(new URL(`./game-slides/${m[1]}/${m[3] ? 't/' : ''}${String(n).padStart(2, '0')}.webp`, import.meta.url)); } catch { return send(res, 404, { error: 'Слайд не найден' }, origin); }
    const h = { 'content-type': 'image/webp', 'content-length': buf.length, 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff', vary: 'Origin' };
    if (origin) Object.assign(h, { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'content-type,x-stand-token,x-stand-tester' });
    res.writeHead(200, h); return res.end(buf);
  }
  const fn = routes[`${req.method} ${path}`];
  if (!fn) return send(res, 404, { error: 'not found' }, origin);
  if (origin && !ORIGINS.includes(origin)) return send(res, 403, { error: 'origin' }, origin);
  try {
    const body = req.method !== 'POST' ? {} : path === '/api/game/stt' ? await readRaw(req, VOICE_RATE * (VOICE_MAX_S + 1)) : await readBody(req);
    let u = null;
    if (!['/api/health', '/api/login', '/api/guest', '/api/school-login'].includes(path)) { u = await auth(req); if (!u) return send(res, 401, { error: 'Войдите снова' }, origin); }
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0];
    send(res, 200, await fn(req, body, u, res, ip), origin);
  } catch (e) { const code = e.code >= 400 && e.code < 600 ? e.code : 500; if (code >= 500) console.error(e); send(res, code, { error: code >= 500 && code !== 502 && !/^ai/.test(e.message) ? 'Ошибка сервера' : (code === 502 ? 'ИИ сейчас не ответил, попробуйте ещё раз' : e.message) }, origin); }
}).listen(PORT, () => console.log('stand api on', PORT));
