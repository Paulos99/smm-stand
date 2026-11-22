import { voiceFor } from './speech.mjs';
// «ШТАБ. Операция СММ»: server-authoritative game state (stars, XP, ranks, streak, badges) + AI client for the brief step.
import { existsSync, readFileSync } from 'node:fs';
import { createHash, createHmac, randomBytes } from 'node:crypto';
// content with answers lives only on the server (game-content/), the client gets a step only when it is unlocked
const gradeUrl = existsSync(new URL('./game-content/grade.js', import.meta.url)) ? './game-content/grade.js' : '../web/game/content/grade.js';
const { gradeStep, itemErrors } = await import(gradeUrl);
const BCLIENTS = (await import('./game-content/battle-clients.js')).default; // fallback clients for battles
const BPOOL = await import('./game-content/battle-pool.js'), BANK = await import('./game-content/battle-bank.js');
const OPS = {};
for (const n of [1, 2, 3, 4, 5, 6]) { const f = new URL(`./game-content/op${n}.js`, import.meta.url); if (existsSync(f)) OPS[n] = (await import(f.href)).default; }
// cosmetic avatar frame bought in the shop: shown to everyone unless the owner took it off
const frameOf = p => (p.bought || []).some(b => b.id === 'frame') && !p.frameOff ? 'agent' : '';
export const SHOP = [
  { id: 'freeze', t: 'Заморозка огонька на день', p: 150, max: 2 },
  { id: 'frame', t: 'Рамка «Агент штаба» для аватара', p: 300, once: true },
  { id: 'review', t: 'Разбор вашего поста куратором', p: 600 },
  { id: 'webinar', t: 'Вебинар агентства бесплатно', p: 900, once: true },
  { id: 'channel', t: 'Месяц в закрытом канале «Разборы штаба»', p: 1200 },
  { id: 'consult', t: 'Консультация агентства, 20 минут', p: 2000 },
];
const SESSION_TYPES = ['brief', 'field', 'storm'];
// theory before practice: lecture text + file list per operation (paid content, served only to signed-in players, never in the public repo)
const SLIDES = (() => { try { return JSON.parse(readFileSync(new URL('./game-slides/slides.json', import.meta.url), 'utf8')); } catch { return {}; } })();
// lesson files (paid content: shipped only inside the API image, never in the public repo); handed out as short-lived signed links
export const FILES = (() => { try { return JSON.parse(readFileSync(new URL('./game-files/manifest.json', import.meta.url), 'utf8')); } catch { return {}; } })();
export const FILE_CHUNK = 2000000, FILE_TTL = 3600;
const fileKey = () => createHash('sha256').update('files:' + (process.env.AWS_SECRET_ACCESS_KEY || process.env.FILES_KEY || 'dev')).digest();
export const fileSig = (op, id, e) => createHmac('sha256', fileKey()).update(`${op}/${id}/${e}`).digest('base64url').slice(0, 32);
const fileMats = op => { const m = FILES[op]; if (!m) return null; const e = Math.floor(Date.now() / 1000) + FILE_TTL;
  return { files: m.files.map(f => ({ id: f.id, title: f.title, format: f.format, bytes: f.bytes, name: f.name, kind: f.kind, pages: f.pages, w: f.w, h: f.h, chunks: Math.ceil(f.bytes / FILE_CHUNK), e, s: fileSig(op, f.id, e) })), missing: m.missing, exp: e }; };
const LECTURES = (() => { try { return JSON.parse(readFileSync(new URL('./game-content/lectures.json', import.meta.url), 'utf8')); } catch { return {}; } })();
const BRIEF_XP = 15, SCHOOL_URL = 'https://smmorbita.ru/';
const TRAIN_TYPES = ['quiz', 'swipe', 'vs', 'cloze', 'pairs', 'tone', 'sort', 'blocks'];

// leagues = ranks: one XP ladder, the badge shows next to the name everywhere (thresholds kept, so nobody loses progress)
export const RANKS = [[0, 'Рекрут'], [300, 'Агент'], [900, 'Оперативник'], [1800, 'Спецагент'], [3000, 'Легенда']];
export const BADGES = [
  { id: 'first', t: 'Задание принято', d: 'Первый пройденный шаг', st: 'accepted' },
  { id: 'clean', t: 'Чистая работа', d: 'Шаг на 3 звезды с первой попытки', st: 'skill' },
  { id: 'puzzle', t: 'Только нужное', d: 'Шифровка без единой ошибки', st: 'news-puzzle' },
  { id: 'interrogator', t: 'Мастер допроса', d: 'Бриф у клиента на 3 звезды', st: 'news-key' },
  { id: 'boss', t: 'Куратор доволен', d: 'Проверка куратора на 3 звезды', st: 'news-stats' },
  { id: 'streak3', t: 'Двигай!', d: 'Три дня учёбы подряд', st: 'news-drag' },
  { id: 'op1', t: 'Пройдено!', d: 'Операция 1 на все 30 звёзд', st: 'news-progress' },
  { id: 'op2', t: 'Точно в ЦА', d: 'Операция 2 на все 30 звёзд', st: 'target' },
  { id: 'op3', t: 'Система работает', d: 'Операция 3 на все 30 звёзд', st: 'news-puzzle' },
  { id: 'op4', t: 'Слово агента', d: 'Операция 4 на все 30 звёзд', st: 'news-phone' },
  { id: 'op5', t: 'Генератор идей', d: 'Операция 5 на все 30 звёзд', st: 'skill' },
  { id: 'op6', t: 'Агент 007', d: 'Операция 6 на все 30 звёзд', st: 'school' },
  { id: 'editor', t: 'Рука редактора', d: 'Полевое задание на 10 из 10', st: 'news-stats' },
  { id: 'train3', t: 'Тренировка в привычку', d: 'Три тренировки дня', st: 'news-drag' },
  { id: 'mission', t: 'Лучшая работа недели', d: 'Редкий знак: работа выбрана преподавателем', st: 'mission-best', rare: true },
];
const rankOf = xp => { let i = 0; RANKS.forEach(([n], j) => { if (xp >= n) i = j; }); return { rank: RANKS[i][1], league: i, floor: RANKS[i][0], nextRank: RANKS[i + 1]?.[1] || '', nextXp: RANKS[i + 1]?.[0] || 0 }; };
const leagueOf = xp => rankOf(xp).league;
// XP is also logged per Moscow day for the weekly top
const TEAM_TZ = 'Europe/Moscow';
function addXp(p, n) { p.xp += n; if (n > 0) { const d = dayIn(TEAM_TZ); p.dxp ||= {}; p.dxp[d] = (p.dxp[d] || 0) + n; const t = dnum(d); for (const k of Object.keys(p.dxp)) if (dnum(k) < t - 21) delete p.dxp[k]; } }
const weekStart = () => { const t = dnum(dayIn(TEAM_TZ)); return t - (new Date(t * 864e5).getUTCDay() + 6) % 7; };
const weekXp = p => { const w = weekStart(); return Object.entries(p.dxp || {}).reduce((a, [d, n]) => a + (dnum(d) >= w ? n : 0), 0); };
const pidOf = key => createHash('sha256').update('stand-team|' + key).digest('hex').slice(0, 12);
const validTz = tz => { try { new Intl.DateTimeFormat('en-CA', { timeZone: tz }); return tz; } catch { return ''; } };
const dayIn = (tz, t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
const dnum = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5;
const dstr = n => new Date(n * 864e5).toISOString().slice(0, 10);
const blank = (u) => ({ k: 'g:' + u.key, name: u.tester, xp: 0, spent: 0, bought: [], stars: {}, first: {}, badges: [], streak: { count: 0, last: '', best: 0 }, freeze: 0, days: {}, tz: '', train: { last: '', n: 0 }, created: Date.now() });
const err = (m, code = 400) => Object.assign(new Error(m), { code });
const stepOf = (op, n) => OPS[op]?.[n - 1];
const briefed = (p, op) => !LECTURES[op] || !!p.brief?.[op] || (p.stars[op] || []).some(k => k != null);
const unlocked = (p, op, n) => opOpen(p, op) && (n === 1 ? briefed(p, op) : ((p.stars[op] || [])[n - 2] ?? -1) >= 1);
const opDone = (p, n) => (p.stars[n] || []).length === 10 && p.stars[n].every(s => s === 3);
const opOpen = (p, n) => n === 1 || opDone(p, n - 1);

function learnDay(p, tz, give) { // learning day in the student's timezone, soft streak with freeze
  const today = dayIn(tz), t = dnum(today), last = p.streak.last ? dnum(p.streak.last) : -1e9;
  if (t !== last) {
    if (t - last === 1) p.streak.count += 1;
    else if (t - last === 2 && p.freeze > 0) { p.freeze -= 1; p.days[dstr(t - 1)] = 'freeze'; p.streak.count += 1; }
    else p.streak.count = 1;
    p.streak.last = today; p.streak.best = Math.max(p.streak.best || 0, p.streak.count);
    if (p.streak.count % 7 === 0 && p.freeze < 2) p.freeze += 1;
  }
  p.days[today] = 'ok';
  for (const d of Object.keys(p.days)) if (dnum(d) < t - 40) delete p.days[d];
  if (p.streak.count >= 3) give('streak3');
}
const strip = it => { const { persona, rx, ...rest } = it; return rest; };
function view(p, tz) {
  const today = dayIn(tz), t = dnum(today);
  const last = p.streak.last ? dnum(p.streak.last) : -1e9;
  const alive = t - last <= 1 || (t - last === 2 && p.freeze > 0);
  const dow = (new Date(t * 864e5).getUTCDay() + 6) % 7; // 0 = Monday
  const week = [...Array(7)].map((_, i) => { const d = dstr(t - dow + i); return p.days[d] || (d === today ? 'today' : ''); });
  const r = rankOf(p.xp);
  return { name: p.name, xp: p.xp, ...r, weekXp: weekXp(p), bt: p.bt || { win: 0, draw: 0, lose: 0 }, leagues: RANKS.map(([xp, t]) => ({ xp, t })), balance: p.xp - (p.spent || 0) - Object.values(p.hold || {}).reduce((a, x) => a + (+x || 0), 0), bought: (p.bought || []).slice(-20), shop: SHOP.map(({ id, t, p: price }) => ({ id, t, p: price })), trainedToday: p.train?.last === today, trainings: p.train?.n || 0,
    streak: alive ? p.streak.count : 0, best: p.streak.best || 0, freeze: p.freeze, stars: p.stars, today, week,
    badges: BADGES.map(b => ({ ...b, on: p.badges.includes(b.id) })), ops: Object.keys(OPS).map(Number), briefed: [1, 2, 3, 4, 5, 6].filter(n => briefed(p, n)), lectures: Object.keys(LECTURES).map(Number), open: [1, 2, 3, 4, 5, 6].filter(n => opOpen(p, n)) };
}

const TOPIC_RX = {
  goal: /(15|18|вторник|тих(ие|ое)|пуст|больше гост|посещ)/i, aud: /(офис|коворкинг|студент|колледж)/i, offer: /(комбо|сырник|290|акци)/i,
  metric: /(статистик|кодов|не отмеча|не знаем, откуда|касс)/i, res: /(15 тысяч|15 000|бюджет|Оля|администратор)/i, time: /(месяц|две недели|2 недели|срок)/i,
};
// judge: which brief facts the WHOLE dialogue has established (client told it, or the student stated/proposed it and the client agreed or did not object)
const JUDGE = it => `Ты проверяешь учебный бриф SMM-специалиста с владельцем бизнеса. Прочитай весь диалог целиком и реши, какие пункты брифа в нём уже установлены.
Пункт считается установленным, если выполнено хотя бы одно:
1) клиент сам назвал нужный факт (даже коротко или своими словами);
2) специалист сам сформулировал или предложил этот пункт конкретно (например, назвал целевую аудиторию, предложение, срок, способ измерения), а клиент согласился, одобрил или не возразил;
3) факт прозвучал в уточняющем вопросе специалиста, и клиент его подтвердил.
Не считается: специалист только спросил, а ответа нет; ответ расплывчатый без конкретики («всем», «посмотрим»); клиент возразил.
Не считается и догадка: если факт не прозвучал прямо, а только «подразумевается» или «следует из контекста», пункт не установлен.
Пункты (код: что нужно выяснить):
${it.topics.map(t => `- ${t.id}: ${t.t}. ${t.hint || ''}`).join('\n')}
Верни строго JSON без текста вокруг: {"covered":["коды установленных пунктов"],"why":{"код":"дословная цитата из диалога, где факт прозвучал"}}`;
const AGREE = /(^|[^а-яё])(да|ага|согласн|отлично|хорошо|давайте|подходит|супер|идёт|идет|договорились|можно|поддерживаю|жду)/i;
const CLIENT = `Ты Марина, владелица кофейни «Точка тепла» у центра Иванова (ул. Ленина, 5, с 8 до 21). К тебе пришёл начинающий SMM-специалист собирать бриф. Ты НЕ специалист по SMM и не ассистент: не давай советов по продвижению, не составляй бриф, не задавай вопросов про его услуги, не говори, что ты ИИ. Отвечай живо и разговорно, своими словами, от первого лица, 1–3 коротких предложения, только на то, о чём спросили. Не зачитывай факты списком и не раскрывай сразу несколько тем, если спросили про одну. На расплывчатый вопрос отвечай расплывчато или переспроси.
Факты, которые ты раскрываешь только на прямой вопрос:
- goal: по вторникам с 15 до 18 почти пусто, хочешь больше гостей именно в эти часы. Сначала сама просишь просто «сделать ленту поярче».
- aud: рядом офисы и коворкинг, люди 25–40 лет выходят на короткий перерыв; ещё студенты колледжа через дорогу.
- offer: акций раньше не было; готова сделать комбо «кофе и сырник» за 290 ₽ до 18:00.
- metric: статистики нет, касса не отмечает, откуда пришёл гость; готова ввести кодовое слово.
- res: на рекламу готова 15 тысяч в месяц; на сообщения отвечает администратор Оля, обычно вечером; в сообществе ВК около 600 подписчиков, меню там старое.
- time: первые результаты хочешь увидеть за месяц, готова тестировать две недели.
Верни строго JSON без текста вокруг: {"reply":"твой ответ","covered":["…"]}, где covered — коды фактов из списка goal, aud, offer, metric, res, time, которые ты раскрыла в этом ответе.`;

const REVIEW = (it, prev) => `Ты строгий, но доброжелательный куратор СММ-школы. Ученик выполняет полевое задание.
Задание: ${it.task}
Критерии (каждый важен): ${it.criteria.map((c, i) => `${i + 1}) ${c}`).join('; ')}.
Опирайся только на эти критерии и правила урока: ${it.rules || 'польза для читателя, конкретика, понятное действие'}. Не придумывай новых требований.
Оцени текст по шкале 0–10. 10 ставь, когда все критерии выполнены, даже если текст не идеален литературно. Не снижай оценку за стиль, если критерии выполнены.
${prev ? `Это повторная отправка. Прошлая версия получила ${prev.score}/10, тогда ты советовал: ${prev.fix.join('; ')}. Сравни новую версию с прошлой: если советы учтены, оценка должна вырасти. Не находи новые мелкие придирки вместо учтённых.` : ''}
Верни строго JSON без текста вокруг: {"score":N,"good":["что получилось, 1–2 пункта"],"fix":["что исправить, 0–2 пункта, пусто если 10"],"vsPrev":"${prev ? 'одно предложение: что стало лучше или хуже по сравнению с прошлой версией' : ''}"}. Пиши по-русски, на «вы», коротко.`;
const STORM = it => `Ты креативный директор СММ-агентства. Задача мозгового штурма: ${it.task}
Тебе дан список идей ученика. Для каждой идеи по порядку реши: ok — идея относится к задаче и её можно реализовать в соцсетях (true/false); fresh — идея не банальная, не «конкурс репостов» и не «скидка 10%» (true/false); note — 3–8 слов, почему.
Верни строго JSON без текста вокруг: {"ideas":[{"ok":true,"fresh":false,"note":"…"}]}`;

export function gameRoutes({ db, gpt, clip, aiQuota, aiExempt = () => false, extractJson, speech, VOICE_RATE = 16000, VOICE_MAX_S = 60 }) {
  const load = async u => { const p = (await db.get('stand_kv', { k: 'g:' + u.key })) || blank(u); p.spent ||= 0; p.bought ||= []; p.train ||= { last: '', n: 0 }; p.brief ||= {}; return p; };
  const tzOf = (p, raw) => validTz(String(raw || '')) || p.tz || 'Europe/Moscow';
  const sess = async (u, kind, sid) => { sid = clip(sid, 24).replace(/[^\w-]/g, ''); if (!sid) throw err('bad sid'); const k = `g${kind}:${u.key}:${sid}`; return (await db.get('stand_kv', { k })) || { k, at: Date.now(), ttl: Math.ceil(Date.now() / 1000) + 2 * 86400 }; };
  // semantic check of the whole dialogue; facts once checked stay checked (callers merge)
  const judgeBrief = async (it, msgs) => {
    const ids = it.topics.map(t => t.id); if (!msgs?.length) return [];
    const dlg = msgs.slice(-28).map(m => `${m.role === 'user' ? 'Специалист' : 'Клиент'}: ${m.text}`).join('\n');
    try { const j = await askJson(JUDGE(it), [{ role: 'user', text: dlg }], { temperature: 0, maxTokens: 250 }, j => j && (Array.isArray(j.covered) || Array.isArray(j.items))); if (!j) return [];
      // a fact counts only if its quote really is in the dialog: guards against «implied by context» guesses
      const norm = x => String(x || '').toLowerCase().replace(/ё/g, 'е').replace(/^\s*(клиент|специалист)\s*:/, '').replace(/[^а-яa-z0-9]+/g, ''), all = norm(dlg);
      const quoted = c => { if (!j.why || typeof j.why !== 'object') return true; const q = norm(j.why[c]); if (q.length < 6) return false; if (all.includes(q)) return true;
        for (let i = 0; i + 12 <= q.length; i += 4) if (all.includes(q.slice(i, i + 12))) return true; return false; };
      return (j.covered || j.items).map(String).filter(c => ids.includes(c) && quoted(c)); } catch { return []; }
  };
  const askJson = async (system, msgs, opts, ok, raw) => { for (let a = 0; a < 2; a++) { const r = await gpt(system + (a ? ' ВАЖНО: ответь только JSON-объектом.' : ''), msgs, { ...opts, temperature: a ? 0.1 : opts.temperature }); if (raw) raw.text = r.text; try { const j = extractJson(r.text); if (ok(j)) return j; } catch {} } return null; };
  const voiceLimit = async (u, kind) => { const d = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
    if (!aiExempt(u) && await db.incr('stand_kv', { k: `vo:${kind}:${u.key}:${d}` }, 'n') > 80) throw err('На сегодня голосовых хватит, завтра снова можно. Пока можно писать текстом', 429);
    if (await db.incr('stand_kv', { k: `vo:${kind}:all:${d}` }, 'n') > 1500) throw err('Голосовые на сегодня закончились, пишите текстом', 429); };
  const sessItem = async (u, op, n, type) => { const st = stepOf(op, n); const it = st?.items.find(x => x.type === type); if (!it) throw err('Шаг не найден', 404); const p = await load(u); if (!unlocked(p, op, n)) throw err('Шаг пока закрыт', 403); return { st, it }; };
  // ---------- weekly missions, photos, teacher cabinet ----------
  const MREWARD = [150, 100, 70];
  const isTeacher = u => { if (u.role !== 'teacher') throw err('Кабинет открыт в роли «Учитель»', 403); };
  const keyOfPid = async pid => { pid = String(pid || '').slice(0, 12); const kv = await db.scan('stand_kv'); const g = kv.find(x => x.k?.startsWith('g:') && !x.archived && pidOf(x.k.slice(2)) === pid); return g ? g.k.slice(2) : ''; };
  const mlist = async () => { const r = await db.get('stand_kv', { k: 'gml' }); const ms = (await Promise.all((r?.ids || []).map(id => db.get('stand_kv', { k: 'gm:' + id })))).filter(Boolean); return ms.map(mstat); };
  const mstat = m => { if (m.status === 'open' && Date.now() > m.deadline) m.status = 'judging'; return m; };
  const mpub = (m, extra = {}) => ({ id: m.id, title: m.title, client: m.client, task: m.task, criteria: m.criteria || [], deadline: m.deadline, start: m.start, status: m.status, perk: m.perk, xp: MREWARD, winners: (m.winners || []).map(w => ({ name: w.name, place: w.place, pid: pidOf(w.key), text: w.text, link: w.link, img: w.img || '' })), ...extra });
  const imgPath = (kind, id, v) => `/api/game/img/${kind}-${id}?v=${v || 1}`;
  // data URL → validated image bytes (jpeg/png/webp only, size-limited, magic bytes checked)
  function parseImg(dataUrl, max) {
    const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || '')); if (!m) throw err('Нужна картинка JPG, PNG или WebP');
    const buf = Buffer.from(m[2], 'base64'); if (buf.length > max) throw err(`Картинка больше ${Math.round(max / 1024)} КБ, уменьшите её`);
    const ok = m[1] === 'jpeg' ? buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff : m[1] === 'png' ? buf.slice(0, 4).toString('hex') === '89504e47' : buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP';
    if (!ok) throw err('Файл не похож на картинку'); return { type: 'image/' + m[1], b64: buf.toString('base64') };
  }
  // XP, rare badge and perk for mission winners are collected by the winner on their own profile
  const claimMissions = async (u, p) => {
    const ms = await mlist(); p.mclaim ||= []; let got = 0; const won = [];
    for (const m of ms) { if (m.status !== 'done' || p.mclaim.includes(m.id)) continue; const w = (m.winners || []).find(x => x.key === u.key); if (!w) continue;
      p.mclaim.push(m.id); const xp = MREWARD[w.place - 1] || 50; got += xp; if (!p.badges.includes('mission')) p.badges.push('mission');
      if (m.perk) p.bought.push({ id: 'mission-' + m.id, t: m.perk, p: 0, at: Date.now() }); won.push({ title: m.title, place: w.place, xp }); }
    if (got) { addXp(p, got); p.updated = Date.now(); await db.put('stand_kv', p); cache.t = 0; }
    return won;
  };
  // ---------- team helpers ----------
  const BATTLE_XP = { win: 30, draw: 15, lose: 5 }, BATTLE_TTL = 3 * 86400e3, BATTLE_TYPES = ['quiz', 'swipe', 'vs'];
  const card = (key, p) => { const stars = Object.values(p.stars || {}).flat().reduce((a, x) => a + (x || 0), 0); const last = p.streak?.last ? dnum(p.streak.last) : -1e9, t = dnum(dayIn(TEAM_TZ));
    return { pid: pidOf(key), key, name: p.name || 'Агент', xp: p.xp || 0, week: weekXp(p), stars, ops: [1, 2, 3, 4, 5, 6].filter(n => opDone(p, n)).length, streak: t - last <= 1 ? p.streak.count : 0, league: leagueOf(p.xp || 0), badges: (p.badges || []).length, frame: frameOf(p) }; };
  let cache = { t: 0, v: [] };
  const ownsFrame = p => (p.bought || []).some(b => b.id === 'frame');
  const players = async () => { // everyone who has started playing; display names only, the key never leaves the server
    if (Date.now() - cache.t < 15000) return cache.v.map(x => ({ ...x }));
    const kv = await db.scan('stand_kv');
    const hid = new Set(kv.filter(x => x.k?.startsWith('gp:') && x.hidden).map(x => x.k.slice(3)));
    const wins = {}; kv.filter(x => x.k?.startsWith('gm:') && x.status === 'done').forEach(m => (m.winners || []).forEach(w => (wins[w.key] ||= []).push({ title: m.title, place: w.place, text: clip(w.text, 280), img: w.img || '' })));
    const v = kv.filter(x => x.k?.startsWith('g:') && !x.archived && (x.xp > 0 || Object.keys(x.stars || {}).length)).map(x => { const c = card(x.k.slice(2), x); c.photo = x.photo && !hid.has(c.pid) ? imgPath('p', c.pid, x.photo) : ''; c.badgeIds = x.badges || []; c.works = wins[c.key] || []; return c; });
    cache = { t: Date.now(), v }; return v.map(x => ({ ...x }));
  };
  const strip2 = list => list.map(({ key, ...x }) => x);
  const index = async (key, id) => { const k = 'gbi:' + key; const r = (await db.get('stand_kv', { k })) || { k, ids: [] }; r.ids = [id, ...r.ids.filter(x => x !== id)].slice(0, 30); await db.put('stand_kv', r); };
  const getBattle = async (id, u) => { id = String(id || '').replace(/[^\w]/g, '').slice(0, 20); const bt = id && await db.get('stand_kv', { k: 'gbt:' + id }); if (!bt || (bt.a !== u.key && bt.b !== u.key)) throw err('Баттл не найден', 404); return expire(bt); };
  const expire = bt => { if (bt.st === 'open' && Date.now() > bt.exp) { bt.st = bt.ra && !bt.rb ? 'done' : 'expired'; if (bt.st === 'done') { bt.win = 'a'; bt.noShow = true; } } return bt; };
  const resultFor = (bt, key) => bt.st !== 'done' ? '' : bt.win === 'draw' ? 'draw' : (bt.win === 'a') === (bt.a === key) ? 'win' : 'lose';
  // what one player may see: the opponent's score only after both played (or the battle closed)
  const pub = (bt, key, withItems) => { const mineA = bt.a === key, my = mineA ? bt.ra : bt.rb, op = mineA ? bt.rb : bt.ra;
    const oppKey = mineA ? bt.b : bt.a;
    return { id: bt.id, role: mineA ? 'from' : 'to', status: bt.st, total: bt.items.length, at: bt.at, exp: bt.exp, my: my?.ok ?? null, opp: { pid: pidOf(oppKey), name: mineA ? bt.bn : bt.an, played: !!op, ok: bt.st === 'done' ? (op?.ok ?? null) : null },
      result: resultFor(bt, key), noShow: !!bt.noShow, xp: bt.st === 'done' ? BATTLE_XP[resultFor(bt, key)] : 0, items: withItems && !my && bt.st === 'open' ? bt.items : undefined }; };
  const myBattles = async (u, raw) => {
    const r = await db.get('stand_kv', { k: 'gbi:' + u.key }); if (!r?.ids?.length) return [];
    const bts = (await Promise.all(r.ids.map(id => db.get('stand_kv', { k: 'gbt:' + id })))).filter(Boolean);
    const all = await players(); const lg = new Map(all.map(x => [x.pid, x.league]));
    return Promise.all(bts.map(async bt => { let x; if (bt.v === 2) { const [sa, sb] = await sides(bt); x = pub2(bt, sa, sb, u.key); } else x = pub(expire(bt), u.key); x.opp.league = lg.get(x.opp.pid) ?? 0; return x; }));
  };
  // XP for finished battles is collected by each player on their own profile (nobody writes someone else's progress)
  const claimBattles = async (u, p) => {
    const r = await db.get('stand_kv', { k: 'gbi:' + u.key }); if (!r?.ids?.length) return 0;
    p.bclaim ||= []; let got = 0;
    for (const id of r.ids) {
      if (p.bclaim.includes(id)) continue; const bt = await db.get('stand_kv', { k: 'gbt:' + id }); if (!bt || bt.v === 2) continue; expire(bt);
      if (bt.st !== 'done') continue; const res = resultFor(bt, u.key); const xp = BATTLE_XP[res] || 0;
      if (res === 'lose' && bt.noShow) continue;
      got += xp; p.bclaim = [id, ...p.bclaim].slice(0, 60);
      p.bt ||= { win: 0, draw: 0, lose: 0 }; p.bt[res] = (p.bt[res] || 0) + 1;
    }
    if (got) { addXp(p, got); p.updated = Date.now(); await db.put('stand_kv', p); cache.t = 0; }
    else if (p.bclaim.length && !p.k) { /* new profile: nothing to save */ }
    return got;
  };
  // battle questions: single-answer items from operations both players have opened
  const battleSet = (a, b) => {
    const maxOp = Math.max(1, Math.min(...[a, b].map(p => [1, 2, 3, 4, 5, 6].filter(n => opOpen({ stars: p.stars || {} }, n)).pop() || 1)));
    const pool = []; for (let o = 1; o <= maxOp; o++) for (const st of OPS[o] || []) for (const it of st.items) if (BATTLE_TYPES.includes(it.type)) pool.push(it);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    return pool.slice(0, 6).map(strip);
  };

  // ---------- battles v2: personal async challenges with a stake; rounds from the pool + «Допрос клиента» as the final ----------
  // gbt:<id> (the battle) changes only on accept/decline/cancel; each player writes only their own side record gbp:<id>:<a|b>
  // and their own profile (stake on hold, payout at claim), so nobody ever writes someone else's progress. Status is derived on read.
  const B2 = { acceptMs: 24 * 3600e3, playMs: 48 * 3600e3, maxOut: 5, maxQ: 6, minStake: 10, xp: { win: 20, draw: 10, lose: 5, tech: 10 } };
  const heldOf = p => Object.values(p.hold || {}).reduce((a, x) => a + (+x || 0), 0);
  const balOf = p => p.xp - (p.spent || 0) - heldOf(p);
  const sideKey = (id, s) => `gbp:${id}:${s}`;
  const sides = async bt => bt.v === 2 ? Promise.all(['a', 'b'].map(s => db.get('stand_kv', { k: sideKey(bt.id, s) }))) : [null, null];
  const NR = bt => bt.set?.rounds?.length || 3;
  const tot = s => Object.values(s?.r || {}).reduce((a, x) => a + (x?.at ? x.pts || 0 : 0), 0);
  const nDone = s => Object.values(s?.r || {}).filter(x => x?.at).length;
  const derive = (bt, sa, sb) => {
    const now = Date.now(), o = { st: bt.st }, n = NR(bt);
    if (bt.st === 'pending' && now > bt.acceptBy) o.st = 'expired';
    if (bt.st === 'open') {
      const fa = nDone(sa) === n, fb = nDone(sb) === n;
      if (fa && fb) o.st = 'done';
      else if (now > bt.playBy) { if (fa || fb) { o.st = 'done'; o.tech = fa ? 'a' : 'b'; } else o.st = 'expired'; } // nobody finished: cancelled, stakes back
    }
    if (o.st === 'done') { o.ta = tot(sa); o.tb = tot(sb); o.win = o.tech || (o.ta > o.tb ? 'a' : o.tb > o.ta ? 'b' : 'draw'); o.doneAt = o.tech ? bt.playBy : Math.max(sa?.done || 0, sb?.done || 0); }
    return o;
  };
  const res2 = (d, mineA) => d.st !== 'done' ? '' : d.win === 'draw' ? 'draw' : (d.win === 'a') === mineA ? 'win' : 'lose';
  // what one side gets or loses: base reward + the opponent's stake (or minus own); a no-show also loses as much opyt as the winner scored
  const payout = (bt, d, mineA) => { const r = res2(d, mineA); if (!r) return { r, xp: 0, stake: 0, penalty: 0 };
    if (d.tech) return r === 'win' ? { r, xp: B2.xp.tech, stake: bt.stake, penalty: 0 } : { r, xp: 0, stake: -bt.stake, penalty: -(mineA ? d.tb : d.ta) };
    return { r, xp: B2.xp[r], stake: r === 'win' ? bt.stake : r === 'lose' ? -bt.stake : 0, penalty: 0 }; };
  const sidePub = (bt, s) => ({ total: tot(s), rounds: nDone(s), r: (bt.set?.rounds || []).map((_, i) => { const x = s?.r?.[i]; return x?.at ? { pts: x.pts, ...(x.d || {}) } : null; }) });
  const pub2 = (bt, sa, sb, key) => {
    const mineA = bt.a === key, d = derive(bt, sa, sb), my = mineA ? sa : sb, op = mineA ? sb : sa;
    return { v: 2, id: bt.id, role: mineA ? 'from' : 'to', status: d.st, at: bt.at, acceptBy: bt.acceptBy, playBy: bt.playBy || 0, now: Date.now(), stake: bt.stake,
      rounds: (bt.set?.rounds || []).map(r => ({ kind: r.kind, title: BPOOL.TITLES[r.kind] || r.kind, about: BPOOL.ABOUT?.[r.kind] || '' })), my: sidePub(bt, my),
      opp: { pid: pidOf(mineA ? bt.b : bt.a), name: mineA ? bt.bn : bt.an, rounds: nDone(op), played: nDone(op) === NR(bt), ...(d.st === 'done' ? { score: sidePub(bt, op) } : {}) },
      result: res2(d, mineA), tech: !!d.tech, pay: payout(bt, d, mineA) };
  };
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const rnd = a => a[Math.floor(Math.random() * a.length)];
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const DAYS_V = ['в понедельник', 'во вторник', 'в среду', 'в четверг', 'в пятницу', 'в субботу', 'в воскресенье'];
  // repeated answers: 3-word shingles against the player's own recent battle texts
  const shingles = t => { const w = String(t || '').toLowerCase().replace(/ё/g, 'е').match(/[а-яa-z0-9]+/g) || []; const s = new Set(); for (let i = 0; i + 2 < w.length; i++) s.add(w.slice(i, i + 3).join(' ')); return s; };
  const canned = (p, text) => { const a = shingles(text); if (a.size < 4) return 0; let best = 0;
    for (const old of p.btxt || []) { const b = shingles(old); let x = 0; a.forEach(s => { if (b.has(s)) x++; }); best = Math.max(best, x / Math.min(a.size, b.size || 1)); } return best; };
  const remember = (p, text) => { if (String(text || '').trim().length > 15) p.btxt = [clip(text, 400), ...(p.btxt || [])].slice(0, 12); };
  const aiScore = async (system, text, mt = 300) => { const j = await askJson(system, [{ role: 'user', text }], { temperature: 0.2, maxTokens: mt }, j => j && Number.isFinite(+j.score));
    return j ? { score: Math.max(0, Math.min(10, Math.round(+j.score))), verdict: cap(clip(String(j.verdict || ''), 300)), reply: cap(clip(String(j.reply || ''), 400)) } : { score: 0, verdict: 'Судья не ответил, за этот ответ баллов нет.', reply: '' }; };
  const GENERIC = ' Если ответ звучит как общая заготовка и не опирается на этого клиента и его ситуацию, ставь не выше 3.';
  // round types: pick (task stored with the battle, identical for both), view (what the player sees, no keys), score (0–20, may use AI)
  const ROUND_KINDS = {
    format: { ai: true, pick: (nz) => { const n = nz(); const g = rnd(BANK.GOALS); return { niche: cap(n.biz), goal: cap(g.g), options: BANK.FORMATS, best: g.best, ok: g.ok, nid: n.id }; },
      view: t => ({ niche: t.niche, goal: t.goal, options: t.options }), text: a => a?.reason,
      score: async (t, a) => { const ch = +a?.choice; const reason = clip(String(a?.reason || ''), 400).trim();
        const base = ch === t.best ? 12 : (t.ok || []).includes(ch) ? 6 : 0;
        const ai = reason.length >= 10 ? await aiScore(`Ты наставник SMM-школы. Ниша: «${t.niche}». Цель: «${t.goal}». Ученик выбрал формат «${t.options[ch] || '—'}» и объяснил выбор. Оцени объяснение от 0 до 10: связано ли оно с целью и нишей, есть ли конкретный довод, а не общие слова. Если формат выбран неудачно, но довод честный и по делу, ставь не выше 5.${GENERIC} Верни строго JSON без текста вокруг: {"score":N,"verdict":"одно короткое предложение ученику на «вы»"}`, reason) : { score: 0, verdict: 'Объяснения нет, поэтому баллы только за выбор.' };
        return { ai: Math.round(shortCap(reason, ai.score) * 0.8), pts: base, d: { choice: ch, pick: t.options[ch] || '', best: t.options[t.best], hit: ch === t.best ? 'best' : base ? 'ok' : 'miss', reason, verdict: ai.verdict } }; } },
    plan: { pick: (nz) => { const n = nz(); const D = rnd([3, 4, 5]), ev = BANK.EVENTS[n.id] || 'день открытых дверей';
        const ideas = [{ t: `Анонс: ${ev}`, day: D - 3 }, { t: `Напоминание: завтра ${ev}`, day: D - 1 }, { t: 'Сторис прямо с события', day: D }, { t: 'Итоги и фото с события', day: D + 1 }];
        const free = [0, 1, 2, 3, 4, 5, 6].filter(x => !ideas.some(i => i.day === x)); const fil = shuffle(BANK.FILLERS).slice(0, 3); fil.forEach((f, i) => ideas.push({ t: f, day: free[i] }));
        const brief = `${cap(ev)} пройдёт ${DAYS_V[D]}, сторис снимаем прямо там. Анонс за 3 дня, напоминание накануне, итоги на следующий день. ${fil.map((f, i) => `«${f}» ${DAYS_V[free[i]]}`).join(', ')}.`;
        return { client: cap(n.biz), brief, ideas, order: shuffle(ideas.map((_, i) => i)), nid: n.id }; },
      view: t => ({ client: t.client, brief: t.brief, ideas: t.order.map(i => t.ideas[i].t), limit: 60 }),
      score: async (t, a, sec) => { const days = Array.isArray(a?.days) ? a.days : []; const ok = t.order.filter((ix, k) => +days[k] === t.ideas[ix].day).length;
        const late = Math.max(0, Math.ceil((sec - 65) / 10)); return { pts: Math.max(0, Math.round(20 * ok / t.ideas.length) - late), d: { ok, n: t.ideas.length, sec: Math.round(sec), late } }; } },
    pitch: { ai: true, pick: (nz) => { const n = nz(); const g = n.f ? 'f' : 'm'; return { name: rnd(BANK.NAMES[g]), role: `владел${g === 'f' ? 'ица' : 'ец'}: ${n.biz}`, doubt: rnd(BANK.OBJECTIONS).replace('{biz}', n.biz).replace(/\((а)\)/g, g === 'f' ? '$1' : ''), voice: rnd(BANK.VOICE[g]), nid: n.id }; },
      view: t => ({ name: t.name, role: t.role, doubt: t.doubt, limit: 30 }), text: a => a?.text,
      score: async (t, a, sec) => { const text = clip(String(a?.text || ''), 900).trim(); if (text.length < 5) return { pts: 0, ai: 0, d: { text, verdict: 'Питча не было.', reply: '' } };
        const ai = await aiScore(`Ты ${t.name}, ${t.role}. Ты сомневаешься, что тебе нужен SMM: «${t.doubt}». SMM-специалист за 30 секунд пытается тебя убедить. Оцени его питч от 0 до 10: отвечает ли он на твоё сомнение, есть ли понятная выгода для твоего бизнеса, конкретика (цифры, пример, как измерить результат), уверенный и вежливый тон. Пустые обещания и общие слова — не выше 3.${GENERIC}
Верни строго JSON без текста вокруг: {"score":N,"reply":"твой ответ специалисту от первого лица, 1–2 предложения: убедил он тебя или нет","verdict":"одно-два коротких предложения специалисту на «вы» от судьи: что сработало и чего не хватило"}`, text, 350);
        const late = Math.max(0, Math.ceil((sec - 75) / 5)); return { ai: Math.max(0, shortCap(text, ai.score) * 2 - late), pts: 0, d: { text, reply: ai.reply, verdict: ai.verdict, sec: Math.round(sec), late } }; } },
  };
  // a one-liner can't be a strong answer, whatever the model says: under 8 words caps at 2, under 15 at 5 (of 10)
  const shortCap = (txt, sc) => { const w = String(txt || '').split(/\s+/).filter(Boolean).length; return Math.min(sc, w < 8 ? 2 : w < 15 ? 5 : 10); };
  const TOPIC_META = { goal: ['Цель', 'Узнайте, какой результат нужен на самом деле.'], aud: ['Покупатели', 'Спросите, кто клиенты и что для них важно.'], diff: ['Отличие', 'Узнайте, чем бизнес лучше соседей.'],
    offer: ['Предложение', 'Спросите про цены и готовность к акции.'], lim: ['Бюджет и сроки', 'Уточните бюджет, сроки и кто отвечает на сообщения.'] };
  const RULES = 'К тебе пришёл SMM-специалист собирать бриф. Ты НЕ специалист по SMM и не ассистент: не давай советов по продвижению, не составляй бриф, не говори, что ты ИИ. Отвечай живо, разговорно, своими словами, от первого лица, 1–3 коротких предложения, только на то, о чём спросили. Не выдавай несколько тем сразу. На расплывчатый вопрос отвечай расплывчато или переспроси.';
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const personaOf = c => `${c.who} ${RULES}\nФакты, которые раскрываешь только на прямой вопрос:\n${c.topics.map(t => `- ${t.id}: ${t.fact}`).join('\n')}\nВерни строго JSON без текста вокруг: {"reply":"твой ответ","covered":["…"]}, где covered — коды фактов из списка ${c.topics.map(t => t.id).join(', ')}, которые ты раскрыл(а) в этом ответе.`;
  // a fresh AI client for «Допрос» from bank parts (niche, character, budget, hidden detail); the static clients are the fallback
  const genClient = async (n) => {
    const g = n.f ? 'f' : 'm', name = rnd(BANK.NAMES[g]), ch = rnd(BANK.CHARACTERS), budget = rnd(BANK.BUDGETS), tw = rnd(BANK.TWISTS);
    try {
      const j = await askJson(`Придумай клиента для учебного допроса SMM-специалиста. Город Иваново. Бизнес: ${n.biz}. Владел${g === 'f' ? 'ица' : 'ец'}: ${name} (пол ${g === 'f' ? 'женский' : 'мужской'}, все глаголы в этом роде). Характер: ${ch}. Бюджет на продвижение: ${budget}. Скрытая деталь: ${tw}.
Верни строго JSON без текста вокруг: {"title":"название бизнеса в ёлочках","place":"улица и часы работы","greet":"первая реплика клиента от первого лица, на «вы», с заглавной буквы, 1–2 предложения, расплывчатая просьба про соцсети, без цифр","facts":{"goal":"…","aud":"…","diff":"…","offer":"…","lim":"…"},"kw":{"goal":["…"],"aud":["…"],"diff":["…"],"offer":["…"],"lim":["…"]}}
Факты конкретные, с цифрами, временем, ценами, во втором лице («хочешь…», «у тебя…»). goal — настоящая цель с учётом скрытой детали; aud — кто клиенты; diff — чем лучше соседей; offer — цены и на какую акцию готов(а); lim — бюджет ${budget}, сроки и кто отвечает на сообщения. kw — 2–3 приметы каждого факта: числа, цены, время или редкие слова (не общие слова вроде «клиенты», «соцсети», «кофе»).`,
        [{ role: 'user', text: 'Создай клиента.' }], { temperature: 0.9, maxTokens: 900 }, j => j && j.facts && ['goal', 'aud', 'diff', 'offer', 'lim'].every(k => String(j.facts[k] || '').length > 8));
      if (!j) throw new Error('no client');
      const topics = Object.entries(TOPIC_META).map(([id, [t, hint]]) => { const kw = [].concat(j.kw?.[id] || []).map(x => String(x).trim().toLowerCase()).filter(x => /\d/.test(x) || (x.length >= 7 && !/^(клиент|соцсет|покупат|сарафан)/.test(x))).slice(0, 4); // only telling marks; the judge with quotes is the main check
        return { id, t, hint, fact: clip(String(j.facts[id]), 300), rx: kw.length ? '(' + kw.map(esc).join('|') + ')' : '(?!)' }; });
      const title = clip(String(j.title || ''), 60).replace(/[«»"]/g, '');
      const c = { id: 'gen-' + n.id, nid: n.id, voice: rnd(BANK.VOICE[g]), client: { name, role: `${n.biz}${title ? ` «${title}»` : ''}` }, greet: cap(clip(String(j.greet || `Здравствуйте! Я ${name}. Поможете с соцсетями?`), 300).trim()),
        who: `Ты ${name}, владел${g === 'f' ? 'ица' : 'ец'} бизнеса: ${n.biz}${title ? ` «${title}»` : ''} в Иванове (${clip(String(j.place || ''), 80)}). Твой характер: ${ch}.`, topics };
      c.persona = personaOf(c); return c;
    } catch (e) { const s = rnd(BCLIENTS); return { ...s, nid: s.id, voice: '' }; }
  };
  const recentNiches = async keys => { const out = new Set(); for (const k of keys) { const r = await db.get('stand_kv', { k: 'gbi:' + k }); for (const id of (r?.ids || []).slice(0, 8)) { const b = await db.get('stand_kv', { k: 'gbt:' + id }); (b?.set?.niches || []).forEach(x => out.add(x)); } } return out; };
  const battleSet2 = async (keys) => {
    const avoid = await recentNiches(keys), used = new Set();
    const nz = () => { let pool = BANK.NICHES.filter(n => !avoid.has(n.id) && !used.has(n.id)); if (!pool.length) pool = BANK.NICHES.filter(n => !used.has(n.id)); const n = rnd(pool); used.add(n.id); return n; };
    const kinds = shuffle(BPOOL.ROUNDS.filter(k => ROUND_KINDS[k])).slice(0, BPOOL.PER_BATTLE);
    const rounds = kinds.map(kind => ({ kind, t: ROUND_KINDS[kind].pick(nz) }));
    const cl = await genClient(nz());
    rounds.push({ kind: 'dopros', client: cl });
    for (const r of rounds) if (r.kind === 'pitch' && r.t.name === cl.client?.name) { const g = BANK.NAMES.f.includes(r.t.name) ? 'f' : 'm'; r.t.name = rnd(BANK.NAMES[g].filter(x => x !== r.t.name)); } // two different people in one battle
    return { rounds, niches: [...used] };
  };
  const personaReply = async (cl, msgs) => {
    const hist = msgs.slice(-16).map(m => m.role === 'assistant' ? { role: 'assistant', text: JSON.stringify({ reply: m.text }) } : m), raw = {};
    const j = await askJson(cl.persona, hist, { temperature: 0.5, maxTokens: 300 }, j => j && (j.reply || j.answer || j.text), raw);
    const rt = String(raw.text || ''), rm = rt.match(/"(?:reply|answer|text)"\s*:\s*("(?:[^"\\]|\\.)*")/); let plain = '';
    if (rm) { try { plain = JSON.parse(rm[1]).trim(); } catch {} } if (!plain) plain = rt.split('```')[0].split(/[\[{]/)[0].trim();
    let reply = j ? clip(String(j.reply || j.answer || j.text), 600).trim() : plain.length > 3 ? clip(plain, 600) : '';
    if (!reply) reply = 'Простите, отвлеклись. Повторите, пожалуйста, вопрос?';
    reply = reply.charAt(0).toUpperCase() + reply.slice(1); return reply.replace(new RegExp('^(' + cl.client.name + '|Заказчик|Клиент)\\s*:\\s*', 'i'), '');
  };
  const IDEA = cl => `Ты судья учебного баттла SMM-специалистов. Агент поговорил с клиентом (${cl.client.name}, ${cl.client.role}) и предложил свою идею продвижения. Оцени идею от 0 до 10:
- опирается ли она на то, что клиент сказал в диалоге (цель, покупатели, отличие, предложение, бюджет и сроки);
- конкретна ли она: что именно сделать, для кого, какое действие должен сделать читатель и как понять, что сработало;
- реалистична ли при бюджете клиента.
Пустая идея, идея не про этого клиента или общие слова — 0–2 балла. Не придумывай факты, которых нет в диалоге.${GENERIC}
Верни строго JSON без текста вокруг: {"score":N,"verdict":"1–2 коротких предложения агенту на «вы»: что сильное и чего не хватило"}`;
  const scoreDopros = async (cl, msgs, offer) => {
    const ids = cl.topics.map(t => t.id);
    const cov = new Set(await judgeBrief({ topics: cl.topics }, msgs)); // facts only with a real quote from the dialog
    for (const t of cl.topics) { let rx; try { rx = new RegExp(t.rx, 'i'); } catch { continue; } if (msgs.some(m => m.role === 'assistant' && rx.test(m.text))) cov.add(t.id); }
    const dlg = msgs.map(m => `${m.role === 'user' ? 'Агент' : 'Клиент'}: ${m.text}`).join('\n');
    const ai = offer.length >= 20 ? await aiScore(IDEA(cl), `Диалог:\n${dlg}\n\nИдея агента:\n${offer}`, 300) : { score: 0, verdict: 'Идеи нет, поэтому баллы только за факты.' };
    const facts = ids.filter(x => cov.has(x));
    return { pts: Math.round(12 * facts.length / ids.length), ai: Math.round(shortCap(offer, ai.score) * 0.8), d: { facts: facts.length, n: ids.length, got: cl.topics.filter(t => cov.has(t.id)).map(t => t.t), idea: ai.score, verdict: ai.verdict, offer } };
  };
  const getB = async (id, u) => { id = String(id || '').replace(/[^\w]/g, '').slice(0, 20); const bt = id && await db.get('stand_kv', { k: 'gbt:' + id }); if (!bt || (bt.a !== u.key && bt.b !== u.key)) throw err('Баттл не найден', 404); return bt; };
  const mySide = async (bt, u) => { const s = bt.a === u.key ? 'a' : 'b'; const k = sideKey(bt.id, s); const x = (await db.get('stand_kv', { k })) || { k, ttl: bt.ttl }; x.r ||= {}; return x; };
  const playable = async bt => { if (bt.v !== 2) throw err('Это баттл старого формата'); const [sa, sb] = await sides(bt); const d = derive(bt, sa, sb); if (d.st !== 'open') throw err(d.st === 'pending' ? 'Соперник ещё не принял вызов' : 'Баттл уже закрыт'); };
  // stake and rewards of closed v2 battles: each player settles only their own profile, in the order battles closed (win streak)
  const claim2 = async (u, p) => {
    const r = await db.get('stand_kv', { k: 'gbi:' + u.key }); if (!r?.ids?.length) return { gain: 0, list: [] };
    p.bclaim ||= []; p.hold ||= {}; const todo = [];
    for (const id of r.ids) { if (p.bclaim.includes(id)) continue; const bt = await db.get('stand_kv', { k: 'gbt:' + id }); if (!bt || bt.v !== 2) continue;
      const [sa, sb] = await sides(bt); const d = derive(bt, sa, sb); if (d.st === 'pending' || d.st === 'open') continue; todo.push({ bt, d, at: d.doneAt || bt.acceptBy || bt.at }); }
    if (!todo.length) return { gain: 0, list: [] };
    todo.sort((x, y) => x.at - y.at); let gain = 0; const list = [];
    for (const { bt, d } of todo) {
      delete p.hold[bt.id]; p.bclaim = [bt.id, ...p.bclaim].slice(0, 80);
      if (d.st !== 'done') continue;
      const pay = payout(bt, d, bt.a === u.key); p.bt ||= { win: 0, draw: 0, lose: 0 }; p.bt[pay.r] = (p.bt[pay.r] || 0) + 1;
      let bonus = 0; if (pay.r === 'win') { p.bt.streak = (p.bt.streak || 0) + 1; p.bt.best = Math.max(p.bt.best || 0, p.bt.streak); bonus = Math.min(20, 5 * (p.bt.streak - 1)); } else if (pay.r === 'lose') p.bt.streak = 0;
      const delta = pay.xp + bonus + pay.stake + pay.penalty; gain += delta;
      if (delta > 0) addXp(p, delta); else p.xp = Math.max(0, p.xp + delta);
      list.push({ id: bt.id, r: pay.r, delta, bonus, streak: p.bt.streak || 0 });
    }
    p.updated = Date.now(); await db.put('stand_kv', p); cache.t = 0; return { gain, list };
  };
  return {
    'GET /api/game/state': async (req, b, u) => {
      const p = await load(u); const tz = tzOf(p, new URL(req.url, 'http://x').searchParams.get('tz'));
      const before = rankOf(p.xp).rank; const bgain = (await claimBattles(u, p)) + (await claim2(u, p).catch(e => { console.error('claim2', e.message); return { gain: 0 }; })).gain; const won = await claimMissions(u, p).catch(() => []); const after = rankOf(p.xp).rank;
      const bts = await myBattles(u).catch(() => []);
      const news = { incoming: bts.filter(x => x.v === 2 ? x.status === 'pending' && x.role === 'to' : x.status === 'open' && x.role === 'to' && x.my == null).map(x => ({ id: x.id, name: x.opp.name, stake: x.stake || 0 })), turn: bts.filter(x => x.v === 2 && x.status === 'open' && x.my.rounds < x.rounds.length).length, done: bts.filter(x => x.status === 'done').slice(0, 5).map(x => ({ id: x.id, name: x.opp.name, result: x.result, at: x.at })), gain: bgain, rankUp: after !== before ? after : '' };
      const ph = p.photo ? await db.get('stand_kv', { k: 'gp:' + pidOf(u.key) }) : null;
      const cel = await db.get('stand_kv', { k: 'gcel:' + u.key }).catch(() => null); // finale shown (kept apart from progress)
      return { ...view(p, tz), celebrated: cel?.ops || [], briefAt: p.brief || {}, frame: frameOf(p), hasFrame: ownsFrame(p), role: u.role, me: pidOf(u.key), battles: news, missionWins: won, photo: ph && !ph.hidden ? imgPath('p', pidOf(u.key), p.photo) : '', photoHidden: !!ph?.hidden };
    },
    // the client gets the unlocked steps of an operation (answers included for instant feedback); locked steps come as titles only
    'GET /api/game/op': async (req, b, u) => {
      const op = +new URL(req.url, 'http://x').searchParams.get('op') | 0; const steps = OPS[op]; if (!steps) throw err('Операция ещё готовится', 404);
      const p = await load(u); if (!opOpen(p, op)) throw err('Операция пока закрыта', 403);
      return { steps: steps.map((st, i) => unlocked(p, op, i + 1) ? { ...st, items: st.items.map(strip) } : { id: st.id, m: st.m, title: st.title, locked: true }) };
    },
    'GET /api/game/lecture': async (req, body, u) => {
      const op = +new URL(req.url, 'http://x').searchParams.get('op') | 0; const L = LECTURES[op]; if (!L) throw err('Брифинг этой операции ещё готовится', 404);
      const p = await load(u); if (!opOpen(p, op)) throw err('Операция пока закрыта', 403);
      return { ...L, done: briefed(p, op), xp: BRIEF_XP, school: SCHOOL_URL, slides: SLIDES[op] ? { n: SLIDES[op].length, w: SLIDES[op][0][0], h: SLIDES[op][0][1] } : null, mats: fileMats(op) };
    },
    'POST /api/game/celebrated': async (req, body, u) => { // the operation finale was shown; stored apart from progress, played once
      const p = await load(u); const ops = [].concat(body.ops ?? body.op).map(n => +n | 0).filter(n => n >= 1 && n <= 6 && opDone(p, n));
      const k = 'gcel:' + u.key; const cur = (await db.get('stand_kv', { k })) || { k, ops: [] };
      const add = ops.filter(n => !cur.ops.includes(n)); if (add.length) { cur.ops = [...cur.ops, ...add].sort(); cur.at = Date.now(); await db.put('stand_kv', cur); }
      return { celebrated: cur.ops };
    },
    'POST /api/game/briefing': async (req, body, u) => {
      const op = +body.op | 0; if (!LECTURES[op]) throw err('Нет такого брифинга', 404);
      const p = await load(u); if (!opOpen(p, op)) throw err('Операция пока закрыта', 403);
      const tz = validTz(body.tz) || p.tz || 'Europe/Moscow'; const before = rankOf(p.xp).rank; let gain = 0;
      if (!p.brief[op]) { p.brief[op] = Date.now(); gain = BRIEF_XP; addXp(p, gain); learnDay(p, tz, id => { if (!p.badges.includes(id)) p.badges.push(id); }); p.updated = Date.now(); await db.put('stand_kv', p); }
      const after = rankOf(p.xp).rank;
      return { gain, rankUp: after !== before ? after : '', state: view(p, tz) };
    },
    // ---------- team: leaderboard, leagues, partner battles ----------
    'GET /api/game/team': async (req, b, u) => {
      const p = await load(u); await claimBattles(u, p); await claim2(u, p).catch(e => console.error('claim2', e.message));
      const all = await players(); const me = pidOf(u.key);
      if (!all.some(x => x.pid === me)) all.push(card(u.key, p));
      const lg = leagueOf(p.xp);
      const list = all.map(x => ({ ...x, me: x.pid === me, can: x.pid !== me, lock: '' }));
      const team = { players: list.length, stars: list.reduce((a, x) => a + x.stars, 0), opsDone: list.reduce((a, x) => a + x.ops, 0), week: list.reduce((a, x) => a + x.week, 0), active: list.filter(x => x.week > 0).length };
      return { me, league: lg, players: strip2(list), leagues: RANKS.map(([xp, t], i) => ({ i, t, xp, n: list.filter(x => x.league === i).length })), team, battles: await myBattles(u), weekStart: dstr(weekStart()), win: BATTLE_XP, b2: { xp: B2.xp, minStake: B2.minStake, maxOut: B2.maxOut, balance: balOf(p), maxStake: Math.floor(balOf(p) / 2), acceptH: Math.round(B2.acceptMs / 36e5), playH: Math.round(B2.playMs / 36e5), streak: p.bt?.streak || 0, best: p.bt?.best || 0, rounds: BPOOL.ROUNDS.map(k => BPOOL.TITLES[k]) } };
    },

    // ---------- battles v2 ----------
    'POST /api/game/battle/new': async (req, body, u, res, ip) => {
      const to = String(body.to || '').slice(0, 12); const me = pidOf(u.key); if (to === me) throw err('Нельзя вызвать самого себя');
      const p = await load(u); const all = await players(); const opp = all.find(x => x.pid === to); if (!opp) throw err('Агент не найден', 404);
      const bal = balOf(p), max = Math.floor(bal / 2), stake = Math.round(+body.stake || 0);
      if (max < B2.minStake) throw err(`Для ставки нужно хотя бы ${B2.minStake * 2} опыта на счёте. Сейчас: ${Math.max(0, bal)}`);
      if (!(stake >= B2.minStake && stake <= max)) throw err(`Ставка от ${B2.minStake} до ${max} опыта`);
      const mine = await myBattles(u);
      if (mine.some(x => ['pending', 'open'].includes(x.status) && x.opp.pid === to)) throw err('С этим агентом баттл уже идёт');
      if (mine.filter(x => x.v === 2 && ['pending', 'open'].includes(x.status) && x.role === 'from').length >= B2.maxOut) throw err(`Можно держать не больше ${B2.maxOut} своих вызовов. Дождитесь ответа на прошлые`);
      const id = Date.now().toString(36) + randomBytes(3).toString('hex'); const now = Date.now();
      const bt = { k: 'gbt:' + id, id, v: 2, a: u.key, b: opp.key, an: p.name || u.tester, bn: opp.name, stake, at: now, acceptBy: now + B2.acceptMs, st: 'pending', ttl: Math.ceil(now / 1000) + 30 * 86400 };
      p.hold ||= {}; p.hold[id] = stake; p.updated = now; await db.put('stand_kv', p); // own stake is held until the battle closes
      await db.put('stand_kv', bt); await index(u.key, id); await index(opp.key, id);
      return { battle: pub2(bt, null, null, u.key), balance: balOf(p) };
    },
    'POST /api/game/battle/accept': async (req, body, u, res, ip) => {
      const bt = await getB(body.id, u); if (bt.v !== 2) throw err('Это баттл старого формата');
      if (bt.b !== u.key) throw err('Принять вызов может только тот, кого вызвали'); const d = derive(bt, null, null);
      if (d.st !== 'pending') throw err(d.st === 'expired' ? 'Вызов истёк: прошло больше суток' : 'Вызов уже не активен');
      const p = await load(u); const bal = balOf(p); if (bal < bt.stake) throw err(`Не хватает опыта на ставку: нужно ${bt.stake}, на счёте ${Math.max(0, bal)}. Пройдите шаг или тренировку и возвращайтесь`);
      await aiQuota(u, ip); // the AI builds a fresh client for the final round
      bt.set = await battleSet2([bt.a, bt.b]);
      { const again = await db.get('stand_kv', { k: bt.k }); if (again?.set) return { battle: pub2(again, null, null, u.key), balance: balOf(await load(u)) }; } // a duplicate request already accepted it
      const now = Date.now(); bt.st = 'open'; bt.acc = now; bt.playBy = now + B2.playMs;
      p.hold ||= {}; p.hold[bt.id] = bt.stake; p.updated = now; await db.put('stand_kv', p);
      await db.put('stand_kv', bt);
      return { battle: pub2(bt, null, null, u.key), balance: balOf(p) };
    },
    'POST /api/game/battle/start': async (req, body, u) => {
      const bt = await getB(body.id, u); await playable(bt); const s = await mySide(bt, u); const i = nDone(s);
      if (i >= NR(bt)) throw err('Вы уже сыграли все раунды'); const rd = bt.set.rounds[i];
      if (!s.r[i]) { s.r[i] = { start: Date.now() }; await db.put('stand_kv', s); }
      if (rd.kind === 'dopros') { const cl = rd.client; return { i, kind: 'dopros', title: BPOOL.TITLES.dopros, maxQ: B2.maxQ, client: cl.client, greet: cl.greet, msgs: s.r[i].msgs || [], stages: cl.topics.map(t => t.t) }; }
      return { i, kind: rd.kind, title: BPOOL.TITLES[rd.kind], task: ROUND_KINDS[rd.kind].view(rd.t), started: s.r[i].start, now: Date.now() };
    },
    'POST /api/game/battle/round': async (req, body, u, res, ip) => {
      const bt = await getB(body.id, u); await playable(bt); const s = await mySide(bt, u); const i = nDone(s);
      if (+body.i !== i) throw err('Этот раунд уже сыгран'); const rd = bt.set.rounds[i]; const cur = s.r[i] || { start: Date.now() };
      const sec = (Date.now() - (cur.start || Date.now())) / 1000; const p = await load(u); let out;
      if (rd.kind === 'dopros') {
        const offer = clip(String(body.answer?.offer || ''), 1200).trim(); if ((cur.msgs || []).filter(m => m.role === 'user').length < 1) throw err('Сначала задайте клиенту хотя бы один вопрос');
        await aiQuota(u, ip); out = await scoreDopros(rd.client, cur.msgs || [], offer); out.text = offer;
      } else { const K = ROUND_KINDS[rd.kind]; if (K.ai) await aiQuota(u, ip); out = await K.score(rd.t, body.answer || {}, sec); out.text = K.text?.(body.answer); }
      // the same words as in your previous battles: the AI part of the score is halved
      if (out.text && out.ai) { const sim = canned(p, out.text); if (sim > 0.5) { out.ai = Math.floor(out.ai / 2); out.d.canned = true; } }
      remember(p, out.text);
      const pts = Math.max(0, Math.min(20, (out.pts || 0) + (out.ai || 0)));
      { const again = await mySide(bt, u); if (again.r[i]?.at) throw err('Этот раунд уже сыгран'); } // a duplicate request got here first
      s.r[i] = { ...cur, pts, d: out.d, at: Date.now() }; if (nDone(s) === NR(bt)) s.done = Date.now();
      await db.put('stand_kv', s); p.updated = Date.now(); await db.put('stand_kv', p);
      const [sa, sb] = await sides(bt); const before = rankOf(p.xp).rank; const cl = await claim2(u, await load(u)); const p2 = await load(u);
      return { battle: pub2(bt, sa, sb, u.key), round: { i, pts, ...out.d }, gain: cl.gain, claims: cl.list, rankUp: rankOf(p2.xp).rank !== before ? rankOf(p2.xp).rank : '', state: { ...view(p2, tzOf(p2)), balance: balOf(p2) } };
    },
    'POST /api/game/battle/ask': async (req, body, u, res, ip) => {
      const bt = await getB(body.id, u); await playable(bt); const s = await mySide(bt, u); const i = nDone(s); const rd = bt.set.rounds[i];
      if (rd?.kind !== 'dopros' || !s.r[i]) throw err('Сейчас не допрос');
      const cur = s.r[i]; cur.msgs ||= []; const asked = cur.msgs.filter(m => m.role === 'user').length;
      if (asked >= B2.maxQ) throw err(`Вопросы закончились (${B2.maxQ} из ${B2.maxQ}). Напишите свою идею`);
      const text = clip(body.text, body.voice ? 900 : 600).trim(); if (text.length < 2) throw err('Напишите вопрос');
      await aiQuota(u, ip);
      cur.msgs.push({ role: 'user', text }); const reply = await personaReply(rd.client, cur.msgs); cur.msgs.push({ role: 'assistant', text: reply });
      await db.put('stand_kv', s);
      let audio = ''; if (body.voice && speech) { try { await voiceLimit(u, 'tts'); audio = (await speech.tts(reply, rd.client.voice ? { voice: rd.client.voice } : voiceFor(rd.client.client.name))).toString('base64'); } catch (e) { console.error(e.message); } }
      return { reply, asked: asked + 1, max: B2.maxQ, audio, i: cur.msgs.length - 1 };
    },
    'POST /api/game/battle/tts': async (req, body, u) => {
      const bt = await getB(body.id, u); await playable(bt); const s = await mySide(bt, u); const i = nDone(s); const rd = bt.set.rounds[i]; let text = '', voice;
      if (rd?.kind === 'dopros') { voice = rd.client.voice ? { voice: rd.client.voice } : voiceFor(rd.client.client.name); if (body.what === 'msg') { const m = (s.r[i]?.msgs || [])[+body.i | 0]; if (!m || m.role !== 'assistant') throw err('Сообщение не найдено', 404); text = m.text; } else text = rd.client.greet; }
      else if (rd?.kind === 'pitch') { voice = { voice: rd.t.voice || 'alena' }; text = rd.t.doubt; } else throw err('В этом раунде нет голоса');
      await voiceLimit(u, 'tts'); return { audio: (await speech.tts(text, voice)).toString('base64') };
    },
    'GET /api/game/battle': async (req, b, u) => {
      const id = new URL(req.url, 'http://x').searchParams.get('id'); const b2 = await getB(id, u);
      if (b2.v === 2) { const [sa, sb] = await sides(b2); return { battle: pub2(b2, sa, sb, u.key) }; }
      const bt = await getBattle(id, u); return { battle: pub(bt, u.key, true) };
    },
    'POST /api/game/battle/play': async (req, body, u) => {
      const bt = await getBattle(body.id, u); const side = bt.a === u.key ? 'ra' : 'rb';
      if (bt.st !== 'open') throw err('Баттл уже закрыт'); if (bt[side]) throw err('Вы уже сыграли этот баттл');
      const ans = Array.isArray(body.answers) ? body.answers.slice(0, bt.items.length) : [];
      const ok = bt.items.reduce((a, it, i) => a + (itemErrors(it, ans[i]) === 0 ? 1 : 0), 0);
      bt[side] = { ok, at: Date.now() };
      if (bt.ra && bt.rb) { bt.st = 'done'; bt.win = bt.ra.ok > bt.rb.ok ? 'a' : bt.rb.ok > bt.ra.ok ? 'b' : 'draw'; }
      await db.put('stand_kv', bt);
      const p = await load(u); const before = rankOf(p.xp).rank; const claimed = await claimBattles(u, p); const after = rankOf(p.xp).rank;
      return { battle: pub(bt, u.key), gain: claimed, rankUp: after !== before ? after : '', state: view(p, tzOf(p)) };
    },
    'POST /api/game/battle/decline': async (req, body, u) => {
      const b2 = await getB(body.id, u);
      if (b2.v === 2) { // the invited player declines, the challenger withdraws; stakes come back at the next claim
        if (derive(b2, null, null).st !== 'pending') throw err('Вызов уже не активен');
        b2.st = b2.b === u.key ? 'declined' : 'cancelled'; await db.put('stand_kv', b2); const p = await load(u); await claim2(u, p);
        return { ok: true, battles: await myBattles(u), balance: balOf(await load(u)) }; }
      const bt = await getBattle(body.id, u); if (bt.st !== 'open') throw err('Баттл уже закрыт');
      if (bt.b !== u.key || bt.rb) throw err('Отклонить может только тот, кого вызвали');
      bt.st = 'declined'; await db.put('stand_kv', bt); return { ok: true, battles: await myBattles(u) };
    },
    // ---------- missions ----------
    'GET /api/game/missions': async (req, b, u) => {
      const ms = (await mlist()).filter(m => m.status !== 'draft').sort((a, c) => c.start - a.start);
      const cur = ms.find(m => m.status === 'open') || ms.find(m => m.status === 'judging') || (ms[0] && Date.now() - (ms[0].judged || ms[0].deadline) < 7 * 864e5 ? ms[0] : null);
      let mine = null, counts = { joined: 0, sent: 0 };
      if (cur) { const kv = await db.scan('stand_kv'); const subs = kv.filter(x => x.k?.startsWith(`gms:${cur.id}:`)); counts = { joined: subs.length, sent: subs.filter(s => s.sent).length };
        const s = subs.find(x => x.key === u.key); if (s) mine = { text: s.text || '', link: s.link || '', img: s.img ? imgPath('m', cur.id + '-' + pidOf(u.key), s.at) : '', sent: !!s.sent, at: s.at }; }
      return { current: cur ? mpub(cur, { counts }) : null, mine, archive: ms.filter(m => m.status === 'done' && m !== cur).slice(0, 12).map(m => mpub(m)), now: Date.now() };
    },
    'POST /api/game/mission/join': async (req, body, u) => {
      const m = await db.get('stand_kv', { k: 'gm:' + String(body.id || '').slice(0, 20) }); if (!m || mstat(m).status !== 'open') throw err('Миссия сейчас не принимает участников');
      const k = `gms:${m.id}:${u.key}`; const s = (await db.get('stand_kv', { k })) || { k, mission: m.id, key: u.key, name: u.tester, text: '', link: '', sent: false, at: Date.now() };
      await db.put('stand_kv', s); return { ok: true };
    },
    'POST /api/game/mission/submit': async (req, body, u) => {
      const m = await db.get('stand_kv', { k: 'gm:' + String(body.id || '').slice(0, 20) }); if (!m || mstat(m).status !== 'open') throw err('Приём работ закрыт');
      const text = clip(String(body.text || '').trim(), 3000); if (text.length < 30) throw err('Опишите работу хотя бы в паре предложений (от 30 знаков)');
      const link = clip(String(body.link || '').trim(), 300); if (link && !/^https?:\/\/[^\s]+$/i.test(link)) throw err('Ссылка должна начинаться с http:// или https://');
      const k = `gms:${m.id}:${u.key}`; const s = (await db.get('stand_kv', { k })) || { k, mission: m.id, key: u.key, at: Date.now() };
      Object.assign(s, { name: u.tester, text, link, sent: true, at: Date.now() });
      const ik = `gmi:${m.id}-${pidOf(u.key)}`;
      if (body.img) { const im = parseImg(body.img, 120000); await db.put('stand_kv', { k: ik, ...im, at: s.at }); s.img = true; }
      else if (body.removeImg) { s.img = false; await db.del?.('stand_kv', { k: ik }); }
      await db.put('stand_kv', s); return { ok: true };
    },
    // ---------- photo ----------
    'POST /api/game/photo': async (req, body, u) => {
      const p = await load(u); const pid = pidOf(u.key);
      if (body.remove) { delete p.photo; await db.del?.('stand_kv', { k: 'gp:' + pid }); }
      else { const im = parseImg(body.img, 90000); const at = Date.now(); await db.put('stand_kv', { k: 'gp:' + pid, ...im, at, hidden: false }); p.photo = at; }
      p.name ||= u.tester; await db.put('stand_kv', p); cache.t = 0; return { photo: p.photo ? imgPath('p', pid, p.photo) : '' };
    },
    // ---------- teacher cabinet ----------
    'GET /api/game/teacher': async (req, b, u) => {
      isTeacher(u); const kv = await db.scan('stand_kv'); const now = Date.now();
      const gp = new Map(kv.filter(x => x.k?.startsWith('gp:')).map(x => [x.k.slice(3), x]));
      const ps = kv.filter(x => x.k?.startsWith('g:') && !x.archived && (x.xp > 0 || Object.keys(x.stars || {}).length));
      const steps = {}; // per step: stars of everyone who tried it
      const students = ps.map(p => { const c = card(p.k.slice(2), p); const open = [1, 2, 3, 4, 5, 6].filter(n => opOpen(p, n)).pop() || 1; const row = Array.from({ length: 10 }, (_, i) => p.stars?.[open]?.[i] ?? null);
        let at = row.findIndex(k => k == null || k < 3); if (at < 0) at = 9;
        for (const [op, r] of Object.entries(p.stars || {})) r.forEach((k, i) => { if (k == null) return; (steps[op + '-' + (i + 1)] ||= []).push(k); });
        const tried = Object.values(p.stars || {}).flat().filter(k => k != null); const ph = gp.get(c.pid);
        return { pid: c.pid, name: c.name, league: c.league, xp: c.xp, week: c.week, stars: c.stars, ops: c.ops, streak: c.streak, frame: c.frame, avg: tried.length ? +(tried.reduce((a, x) => a + x, 0) / tried.length).toFixed(2) : 0,
          where: { op: open, step: at + 1, title: OPS[open]?.[at]?.title || '', stars: row[at] ?? null, briefed: briefed(p, open) }, last: p.updated || p.created || 0, photo: ph ? imgPath('p', c.pid, ph.at) : '', photoHidden: !!ph?.hidden };
      }).sort((a, c) => c.last - a.last);
      const hard = Object.entries(steps).map(([id, arr]) => { const [op, n] = id.split('-').map(Number); const st = OPS[op]?.[n - 1]; return { id, op, n, title: st?.title || '', m: st?.m || '', tried: arr.length, avg: +(arr.reduce((a, x) => a + x, 0) / arr.length).toFixed(2), below: arr.filter(k => k < 3).length }; })
        .filter(x => x.tried).sort((a, c) => a.avg - c.avg || c.below - a.below).slice(0, 10);
      const ms = (await mlist()).sort((a, c) => c.start - a.start).map(m => { const subs = kv.filter(x => x.k?.startsWith(`gms:${m.id}:`)).map(s => ({ pid: pidOf(s.key), name: s.name, text: s.text, link: s.link, sent: !!s.sent, at: s.at, img: s.img ? imgPath('m', m.id + '-' + pidOf(s.key), s.at) : '' }));
        return { ...mpub(m), subs }; });
      return { students, hard, missions: ms, now };
    },
    'POST /api/game/teacher/mission': async (req, body, u) => {
      isTeacher(u); const f = body.m || {}; const id = f.id ? String(f.id).slice(0, 20) : Date.now().toString(36);
      const old = f.id ? await db.get('stand_kv', { k: 'gm:' + id }) : null; if (f.id && !old) throw err('Миссия не найдена', 404); if (old?.status === 'done') throw err('Итоги уже подведены, миссию не изменить');
      const title = clip(String(f.title || '').trim(), 90), task = clip(String(f.task || '').trim(), 2500); if (title.length < 4 || task.length < 20) throw err('Заполните название и задание');
      const deadline = +new Date(f.deadline); if (!deadline || deadline < Date.now() + 3600e3) throw err('Срок сдачи должен быть хотя бы через час');
      const m = { ...(old || { k: 'gm:' + id, id, start: Date.now(), winners: [] }), title, task, client: clip(String(f.client || '').trim(), 80), criteria: (Array.isArray(f.criteria) ? f.criteria : String(f.criteria || '').split('\n')).map(x => clip(String(x).trim(), 140)).filter(Boolean).slice(0, 6),
        perk: clip(String(f.perk || '').trim(), 90), deadline, status: f.publish === false ? 'draft' : 'open', by: u.tester };
      if (m.status === 'open' && !old?.start) m.start = Date.now();
      await db.put('stand_kv', m); const r = (await db.get('stand_kv', { k: 'gml' })) || { k: 'gml', ids: [] }; if (!r.ids.includes(id)) r.ids.unshift(id); r.ids = r.ids.slice(0, 60); await db.put('stand_kv', r);
      return { ok: true, id };
    },
    'POST /api/game/teacher/judge': async (req, body, u) => {
      isTeacher(u); const m = await db.get('stand_kv', { k: 'gm:' + String(body.id || '').slice(0, 20) }); if (!m) throw err('Миссия не найдена', 404); if (m.status === 'done') throw err('Итоги уже подведены');
      const pids = (Array.isArray(body.winners) ? body.winners : []).slice(0, 3).map(String); if (!pids.length) throw err('Выберите хотя бы одну работу');
      const kv = await db.scan('stand_kv'); const subs = kv.filter(x => x.k?.startsWith(`gms:${m.id}:`) && x.sent);
      m.winners = pids.map((pid, i) => { const s = subs.find(x => pidOf(x.key) === pid); if (!s) throw err('Работа не найдена'); return { key: s.key, name: s.name, place: i + 1, text: clip(s.text, 1200), link: s.link || '', img: s.img ? imgPath('m', m.id + '-' + pid, s.at) : '' }; });
      m.status = 'done'; m.judged = Date.now(); await db.put('stand_kv', m); cache.t = 0; return { ok: true };
    },
    'POST /api/game/teacher/photo': async (req, body, u) => {
      isTeacher(u); const pid = String(body.pid || '').slice(0, 12); const ph = await db.get('stand_kv', { k: 'gp:' + pid }); if (!ph) throw err('Фото не найдено', 404);
      ph.hidden = !!body.hidden; await db.put('stand_kv', ph); cache.t = 0; return { ok: true };
    },
    'POST /api/game/brief': async (req, body, u, res, ip) => {
      const op = +body.op || 1, n = +body.step || 8; const { st, it } = await sessItem(u, op, n, 'brief');
      const s = await sess(u, 'b', body.sid); s.msgs ||= []; s.covered ||= []; s.op = op; s.n = n;
      const text = clip(body.text, body.voice ? 900 : 600).trim(); if (text.length < 2) throw err('Напишите вопрос');
      if (s.msgs.filter(m => m.role === 'user').length >= 14) throw err('Вопросы закончились: нажмите «Завершить бриф»');
      const left = await aiQuota(u, ip);
      s.msgs.push({ role: 'user', text });
      const ids = it.topics.map(t => t.id); const rxs = it.persona ? Object.fromEntries(it.topics.map(t => [t.id, new RegExp(t.rx, 'i')])) : TOPIC_RX;
      const prompt = it.persona || CLIENT;
      // past client turns go to the model as the same JSON it must answer with, so it keeps the format deep into the dialog
      const hist = s.msgs.slice(-16).map(m => m.role === 'assistant' ? { role: 'assistant', text: JSON.stringify({ reply: m.text }) } : m), raw = {};
      const j = await askJson(prompt, hist, { temperature: 0.5, maxTokens: 300 }, j => j && (j.reply || j.answer || j.text), raw);
      // a plain-text answer without JSON is still a usable reply (strip any code fence or JSON tail)
      const rt = String(raw.text || ''), rm = rt.match(/"(?:reply|answer|text)"\s*:\s*("(?:[^"\\]|\\.)*")/); let plain = '';
      if (rm) { try { plain = JSON.parse(rm[1]).trim(); } catch {} } // e.g. {"reply":"…"} {"covered":[…]}: two objects in one answer
      if (!plain) plain = rt.split('```')[0].split(/[\[{]/)[0].trim();
      let reply = j ? clip(String(j.reply || j.answer || j.text), 600).trim() : plain.length > 3 ? clip(plain, 600) : ''; let cov = j ? [].concat(j.covered || []).map(String) : [];
      if (!reply) reply = 'Ой, отвлеклась. Повторите, пожалуйста, вопрос?';
      reply = reply.charAt(0).toUpperCase() + reply.slice(1); // facts in the persona start lowercase and the model sometimes copies that
      reply = reply.replace(new RegExp('^(' + (st.client?.name || 'Марина') + '|Заказчик|Клиент)\\s*:\\s*', 'i'), '');
      for (const [id, rx] of Object.entries(rxs)) if (rx.test(reply) || (rx.test(text) && AGREE.test(reply))) cov.push(id);
      s.msgs.push({ role: 'assistant', text: reply });
      s.covered = [...new Set([...s.covered, ...cov.filter(c => ids.includes(c))])];
      if (s.covered.length < ids.length) s.covered = [...new Set([...s.covered, ...await judgeBrief(it, s.msgs)])];
      await db.put('stand_kv', s);
      let audio = ''; if (body.voice && speech) { try { await voiceLimit(u, 'tts'); audio = (await speech.tts(reply, voiceFor(st.client?.name))).toString('base64'); } catch (e) { console.error(e.message); } }
      return { reply, covered: s.covered, asked: s.msgs.filter(m => m.role === 'user').length, left, audio, i: s.msgs.length - 1 };
    },
    // voice mode of the brief: the client's lines are synthesised (only texts the server knows: the greeting or a reply of this session)
    'POST /api/game/tts': async (req, body, u) => {
      const op = +body.op || 1, n = +body.step || 8; const { st, it } = await sessItem(u, op, n, 'brief');
      let text = '';
      if (body.what === 'msg') { const s = await sess(u, 'b', body.sid); const m = (s.msgs || [])[+body.i | 0]; if (!m || m.role !== 'assistant') throw err('Сообщение не найдено', 404); text = m.text; }
      else text = it.greet || 'Здравствуйте! Я Марина, у меня кофейня «Точка тепла» у центра. Подруга сказала, вы разбираетесь в соцсетях. Сделаете нам ленту поярче?';
      await voiceLimit(u, 'tts');
      return { audio: (await speech.tts(text, voiceFor(st.client?.name))).toString('base64') };
    },
    // the student's voice message: 16 kHz μ-law, at most 60 s; recognised in memory and dropped, nothing is stored
    'POST /api/game/stt': async (req, buf, u) => {
      if (!Buffer.isBuffer(buf) || !speech) throw err('Нет записи');
      const sec = buf.length / VOICE_RATE;
      if (sec > VOICE_MAX_S + 0.5) throw err('Голосовое длиннее минуты', 413);
      if (sec < 0.4) throw err('Голосовое слишком короткое', 400);
      await voiceLimit(u, 'stt');
      const text = await speech.stt(buf);
      if (!text) throw err('Не расслышал. Скажите ещё раз ближе к микрофону или напишите текстом', 422);
      return { text, sec: Math.round(sec * 10) / 10 };
    },
    // «Полевое задание»: AI review 0–10; a resubmission is compared with the previous version
    'POST /api/game/review': async (req, body, u, res, ip) => {
      const op = +body.op | 0, n = +body.step | 0; const { it } = await sessItem(u, op, n, 'field');
      const s = await sess(u, 'r', body.sid); s.v ||= [];
      const text = clip(body.text, 2500).trim(); if (text.length < (it.minLen || 60)) throw err(`Нужно хотя бы ${it.minLen || 60} символов`);
      if (s.v.length >= 6) throw err('Попыток в этом заходе больше нет: завершите задание');
      const left = await aiQuota(u, ip); const prev = s.v.at(-1);
      const j = await askJson(REVIEW(it, prev), [{ role: 'user', text }], { temperature: 0.3, maxTokens: 450 }, j => j && Number.isFinite(+j.score));
      if (!j) throw err('ИИ сейчас не ответил, попробуйте ещё раз', 502);
      let score = Math.max(0, Math.min(10, Math.round(+j.score)));
      const fix = [].concat(j.fix || []).map(x => clip(String(x), 240)).slice(0, 2); const good = [].concat(j.good || []).map(x => clip(String(x), 240)).slice(0, 2);
      if (score >= 9 && !fix.length) score = 10;
      s.v.push({ score, fix, at: Date.now(), len: text.length }); s.best = Math.max(s.best || 0, score); await db.put('stand_kv', s);
      return { score, good, fix, vsPrev: prev ? clip(String(j.vsPrev || ''), 300) : '', prev: prev?.score ?? null, best: s.best, tries: s.v.length, left };
    },
    // «Штурм»: AI marks relevant and fresh ideas
    'POST /api/game/storm': async (req, body, u, res, ip) => {
      const op = +body.op | 0, n = +body.step | 0; const { it } = await sessItem(u, op, n, 'storm');
      const s = await sess(u, 's', body.sid);
      const ideas = [].concat(body.ideas || []).map(x => clip(String(x), 200).trim()).filter(x => x.length >= 4).slice(0, 8);
      if (ideas.length < (it.min || 5)) throw err(`Нужно ${it.min || 5} идей, сейчас ${ideas.length}`);
      if ((s.tries || 0) >= 3) throw err('Попыток в этом заходе больше нет: завершите задание');
      const left = await aiQuota(u, ip);
      const j = await askJson(STORM(it), [{ role: 'user', text: ideas.map((x, i) => `${i + 1}. ${x}`).join('\n') }], { temperature: 0.2, maxTokens: 500 }, j => Array.isArray(j?.ideas) || Array.isArray(j?.items)); // the model often answers with a bare array
      if (j && !j.ideas) j.ideas = j.items;
      if (!j) throw err('ИИ сейчас не ответил, попробуйте ещё раз', 502);
      const marks = ideas.map((t, i) => ({ t, ok: !!j.ideas[i]?.ok, fresh: !!j.ideas[i]?.ok && !!j.ideas[i]?.fresh, note: clip(String(j.ideas[i]?.note || ''), 120) }));
      const good = marks.filter(m => m.ok).length, fresh = marks.filter(m => m.fresh).length;
      const stars = good >= 5 && fresh >= 2 ? 3 : good >= 4 ? 2 : good >= 3 ? 1 : 0;
      s.tries = (s.tries || 0) + 1; s.best = Math.max(s.best ?? 0, stars); s.last = { good, fresh }; await db.put('stand_kv', s);
      return { marks, good, fresh, stars, best: s.best, left };
    },
    'POST /api/game/frame': async (req, body, u) => { // wear or take off a bought frame
      const p = await load(u); if (!ownsFrame(p)) throw err('Рамку сначала нужно получить в Лавке');
      p.frameOff = !body.on; p.updated = Date.now(); await db.put('stand_kv', p); cache.t = 0; return { frame: frameOf(p) };
    },
    'POST /api/game/buy': async (req, body, u) => {
      const it = SHOP.find(x => x.id === body.id); if (!it) throw err('Нет такого товара', 404);
      const p = await load(u); const bal = balOf(p);
      if (bal < it.p) throw err(`Не хватает ${it.p - bal} опыта`);
      if (it.once && p.bought.some(b => b.id === it.id)) throw err('Это уже ваше');
      if (it.id === 'freeze' && p.freeze >= it.max) throw err('Больше двух заморозок в запасе не бывает');
      p.spent += it.p; if (it.id === 'freeze') p.freeze += 1;
      p.bought.push({ id: it.id, t: it.t, p: it.p, at: Date.now() }); if (it.id === 'frame') delete p.frameOff; p.updated = Date.now(); await db.put('stand_kv', p); cache.t = 0;
      return { ok: true, item: it.t, state: view(p, tzOf(p, body.tz)) };
    },
    // «Тренировка дня»: 6 tasks from weak spots of steps already played
    'GET /api/game/training': async (req, b, u) => {
      const p = await load(u); const tz = tzOf(p, new URL(req.url, 'http://x').searchParams.get('tz')); const today = dayIn(tz);
      const k = `gt:${u.key}:${today}`; let s = await db.get('stand_kv', { k });
      if (!s) {
        const pool = [];
        for (const [op, steps] of Object.entries(OPS)) { if (!opOpen(p, +op)) continue; steps.forEach((st, i) => { const got = (p.stars[op] || [])[i]; if (got == null) return; st.items.forEach((it, j) => { if (TRAIN_TYPES.includes(it.type)) pool.push({ w: got < 3 ? 3 : 1, it, src: `${op}.${i + 1}` }); }); }); }
        if (pool.length < 6) OPS[1].slice(0, 3).forEach((st, i) => st.items.forEach(it => { if (TRAIN_TYPES.includes(it.type)) pool.push({ w: 1, it, src: `1.${i + 1}` }); }));
        const pick = []; const bag = pool.slice();
        while (pick.length < 6 && bag.length) { const tot = bag.reduce((a, x) => a + x.w, 0); let r = Math.random() * tot, i = 0; while ((r -= bag[i].w) > 0) i++; pick.push(bag.splice(i, 1)[0]); }
        s = { k, items: pick.map(x => x.it), src: pick.map(x => x.src), weak: pick.filter(x => x.w === 3).length, ttl: Math.ceil(Date.now() / 1000) + 3 * 86400 }; await db.put('stand_kv', s);
      }
      return { step: { id: 'train', m: 'boss', title: 'Тренировка дня', items: s.items.map(strip) }, src: s.src, weak: s.weak, done: p.train.last === today };
    },
    'POST /api/game/finish': async (req, body, u) => {
      const op = +body.op | 0, n = +body.step | 0;
      const p = await load(u); p.name = u.tester; const tz = tzOf(p, body.tz); p.tz = tz;
      const newBadges = []; const give = id => { if (!p.badges.includes(id)) { p.badges.push(id); newBadges.push(id); } };
      const before = rankOf(p.xp).rank;
      if (op === 0) { // daily training
        const today = dayIn(tz); const s = await db.get('stand_kv', { k: `gt:${u.key}:${today}` }); if (!s) throw err('Тренировка не найдена, откройте её заново', 404);
        const g = gradeStep({ items: s.items }, Array.isArray(body.answers) ? body.answers.slice(0, 20) : []);
        const first = p.train.last !== today; let gain = 0;
        if (g.stars >= 1) { gain = first ? 10 + 5 * g.stars : 2; if (first) { p.train.last = today; p.train.n += 1; } learnDay(p, tz, give); if (p.train.n >= 3) give('train3'); }
        addXp(p, gain); p.updated = Date.now(); await db.put('stand_kv', p); const after = rankOf(p.xp).rank;
        return { stars: g.stars, prev: null, best: g.stars, errors: g.errors, total: g.total, gain, training: true, rankUp: after !== before ? after : '', opDone: false, newBadges: BADGES.filter(b => newBadges.includes(b.id)), state: view(p, tz) };
      }
      const step = stepOf(op, n); if (!step) throw err('Этот шаг ещё в разработке', 404);
      if (!opOpen(p, op)) throw err('Операция пока закрыта', 403);
      if (n === 1 && !briefed(p, op)) throw err('Сначала изучите брифинг операции', 403);
      const row = p.stars[op] ||= Array(10).fill(null);
      if (n > 1 && !(row[n - 2] >= 1)) throw err('Сначала пройдите предыдущий шаг', 403);
      let g; const kind = step.items[0].type; const sid = clip(body.answers?.[0]?.sid, 24).replace(/[^\w-]/g, '');
      if (kind === 'brief') {
        const s = sid ? await db.get('stand_kv', { k: `gb:${u.key}:${sid}` }) : null; const T = step.items[0].topics.length;
        if (s?.msgs?.length && (s.covered || []).length < T) { s.covered = [...new Set([...(s.covered || []), ...await judgeBrief(step.items[0], s.msgs)])]; await db.put('stand_kv', s); }
        const c = s?.covered?.length || 0; const asked = s?.msgs?.filter(m => m.role === 'user').length || 0;
        g = { errors: T - c, total: T, stars: c >= T ? 3 : c === T - 1 ? 2 : c >= T - 2 ? 1 : 0, covered: s?.covered || [], asked };
      } else if (kind === 'field') {
        const s = sid ? await db.get('stand_kv', { k: `gr:${u.key}:${sid}` }) : null; const best = s?.best || 0;
        g = { errors: 10 - best, total: 10, score: best, stars: best >= 9 ? 3 : best >= 7 ? 2 : best >= 5 ? 1 : 0 };
        if (best === 10) give('editor');
      } else if (kind === 'storm') {
        const s = sid ? await db.get('stand_kv', { k: `gs:${u.key}:${sid}` }) : null;
        g = { errors: s ? 5 - Math.min(5, s.last.good) : 5, total: 5, stars: s?.best || 0, fresh: s?.last?.fresh || 0 };
      } else g = gradeStep(step, Array.isArray(body.answers) ? body.answers.slice(0, 40) : []);
      const prev = row[n - 1]; const was = opDone(p, op);
      const best = Math.max(prev ?? 0, g.stars);
      let gain = 10 * Math.max(0, g.stars - (prev ?? 0));
      if (prev == null && g.stars >= 1) gain += 5; else if (prev != null && g.stars <= (prev ?? 0) && g.stars >= 1) gain += 2;
      row[n - 1] = prev == null && g.stars === 0 ? 0 : best;
      if (g.stars >= 1) give('first');
      if (g.stars === 3 && prev == null) give('clean');
      if (g.stars === 3 && step.m === 'blocks') give('puzzle');
      if (g.stars === 3 && step.m === 'brief') give('interrogator');
      if (g.stars === 3 && step.m === 'boss') give('boss');
      const opNow = opDone(p, op); if (opNow && !was) { gain += 100; give('op' + op); }
      if (g.stars >= 1) learnDay(p, tz, give);
      addXp(p, gain); p.updated = Date.now(); await db.put('stand_kv', p);
      const after = rankOf(p.xp).rank;
      return { stars: g.stars, prev, best: row[n - 1], errors: g.errors, total: g.total, covered: g.covered, score: g.score, gain, rankUp: after !== before ? after : '', opDone: opNow && !was,
        newBadges: BADGES.filter(b => newBadges.includes(b.id)), state: view(p, tz) };
    },
  };
}
export async function gameProfiles(kv) {
  return kv.filter(x => x.k?.startsWith('g:') && !x.archived).map(p => ({ name: p.name, xp: p.xp, rank: rankOf(p.xp).rank, stars: Object.values(p.stars || {}).flat().reduce((a, b) => a + (b || 0), 0), streak: p.streak?.count || 0, updated: p.updated || p.created }));
}

// public image endpoint for <img> tags (profile photos and mission pictures): only validated images, hidden photos are not served
export async function gameImage(db, path) {
  const m = /^\/api\/game\/img\/(p|m)-([\w-]{1,40})$/.exec(path); if (!m) return null;
  const r = await db.get('stand_kv', { k: (m[1] === 'p' ? 'gp:' : 'gmi:') + m[2] });
  if (!r || r.hidden || !/^image\/(jpeg|png|webp)$/.test(r.type)) return null;
  return { type: r.type, buf: Buffer.from(r.b64, 'base64') };
}
