import assert from 'node:assert/strict';
import { parseGame } from '../web/js/formats/_game-parse.js';
const q = (extra, opts = ['а) SMM-специалист', 'б) Владелец бизнеса', 'в) Подрядчик']) => JSON.stringify({ items: [{ q: 'Кто должен определять цель и достоверные сведения о продукте?', options: opts, why: 'Цель и сведения о продукте даёт владелец бизнеса.', ...extra }] });
const A = r => parseGame(r, 'A')[0];
// old bug: model counts from 1 (answer 2 = б), front used it as 0-based -> в
assert.equal(A(q({ answer: 2 })).a, 1, '1-based number');
assert.equal(A(q({ answer: 1 })).a, 1, '0-based number, explanation decides');
assert.equal(A(q({ correct: 'Владелец бизнеса' })).a, 1, 'exact text');
assert.equal(A(q({ correct: 'б) Владелец бизнеса' })).a, 1, 'text with letter');
assert.equal(A(q({ answer: 'б' })).a, 1, 'letter');
assert.equal(A(q({ answer: 'Б)' })).a, 1, 'letter upper');
assert.equal(A(q({ correct: 'Владелец бизнеса' })).o[1], 'Владелец бизнеса', 'letters stripped');
assert.equal(parseGame(q({ correct: 'Космонавт' }), 'A').length, 0, 'unmappable question dropped');
assert.equal(A('```json\n' + q({ answer: 3 }) + '\n```').a, 2, 'markdown fence, last option');
const tm = s => parseGame(JSON.stringify({ items: [{ q: 'SMM это только посты', truth: s, why: 'Миф.' }] }), 'B')[0];
assert.equal(tm(false).a, 1); assert.equal(tm(true).a, 0); assert.equal(tm('false').a, 1); assert.equal(tm('Миф').a, 1); assert.equal(tm('правда').a, 0);
console.log('game parse tests: ok');
// tolerant parsing for «Правда или миф»
const B = r => parseGame(r, 'B');
assert.equal(B('Вот игра:\n```json\n{"items":[{"q":"а","truth":true,"why":"x"},{"q":"б","truth":false,"why":"y"},]}\n```').length, 2, 'fence + trailing comma');
assert.equal(B('[{"statement":"а","truth":"Правда","explanation":"x"},{"statement":"б","truth":"Миф"}]').length, 2, 'bare array, other field names');
assert.equal(B('{"statements":[{"q":"а","isTrue":false}]}')[0].a, 1, 'other keys');
assert.equal(B('1. {"q":"а","truth":true,"why":"x"}\n2. {"q":"б","truth":false,"why":"y"}').length, 2, 'loose objects');
assert.equal(parseGame('{"questions":[{"question":"Кто?","variants":["Он","Она","Оно"],"correct":"Она","explanation":"Она."}]}', 'A')[0].a, 1, 'quiz other keys');
console.log('tolerant tests: ok');
