import test from 'node:test';
import assert from 'node:assert/strict';
import en from './en.js';
import zh from './zh.js';
import th from './th.js';
import { PHRASES } from './phrases.js';
import { t, tk, normalizeLangs } from './index.js';
import { tx, renderCardBi, hintText } from './content.js';
import { romanizeThai, hasThai } from './thai-pronounce.js';
import { DAILY_QUOTES } from '../daily-quotes.js';

const COMBOS = [['en'], ['zh'], ['th'], ['en', 'zh'], ['en', 'th'], ['zh', 'th'], ['zh', 'en'], ['th', 'en'], ['th', 'zh']];
const THAI = /[\u0E00-\u0E7F]/;

function sampleVars(str) {
  const vars = {};
  for (const m of String(str).matchAll(/\{(\w+)\}/g)) {
    const k = m[1];
    vars[k] = /^(n|i|x|sec|pct|min|max|total|kb|count|sips|shots|round|time)$/i.test(k) ? 2 : k === 'name' ? 'Ana' : `V${k}`;
  }
  return vars;
}

function dupSlashParts(s) {
  const parts = String(s).split(' / ').map((p) => p.trim()).filter((p) => p && !/^\d+$/.test(p));
  return parts.length !== new Set(parts).size;
}

// repeated phrase: a chunk of 6+ chars (letters) that appears twice, ignoring pure numbers
function repeatedPhrase(s) {
  const text = String(s);
  const chunks = text.split(/\s*\/\s*|\s+—\s+|\s*[·|]\s*/).map((c) => c.trim()).filter((c) => c.replace(/[^\p{L}]/gu, '').length >= 6 && c !== 'Vtitle');
  const seen = new Set();
  for (const c of chunks) {
    if (seen.has(c)) return c;
    seen.add(c);
  }
  return null;
}

test('every UI key in every language combination: no repeated phrases, no double bilingual join, no unreplaced placeholders', () => {
  const problems = [];
  for (const key of Object.keys(en)) {
    const vars = sampleVars(en[key] + zh[key] + th[key]);
    for (const langs of COMBOS) {
      const out = t(key, langs, vars);
      if (/\{\w+\}/.test(out)) problems.push(`${key} ${langs}: placeholder in "${out}"`);
      if (dupSlashParts(out)) problems.push(`${key} ${langs}: duplicate part in "${out}"`);
      const rep = repeatedPhrase(out);
      if (rep) problems.push(`${key} ${langs}: repeated "${rep}" in "${out}"`);
      if (!langs.includes('th') && THAI.test(out) && !/^admin\.homeTh$/.test(key)) problems.push(`${key} ${langs}: Thai text outside Thai "${out}"`);
      if (!langs.includes('zh') && /[\u4E00-\u9FFF]/.test(out) && key !== 'admin.homeZh') problems.push(`${key} ${langs}: Chinese outside zh "${out}"`);
    }
  }
  assert.deepEqual(problems, []);
});

test('nested translation params (tk) resolve per language instead of double-joining', () => {
  const cases = [
    ['ntp.spinsPenalty', { n: 2, p: tk('ntp.eachPen', { p: tk('ntp.bottomsUpLong') }) }],
    ['ntp.spinsPenalty', { n: 1, p: tk('ntp.sip1') }],
    ['ntp.drinksPen', { p: tk('ntp.bottomsUpLong') }],
    ['ntp.eachPen', { p: tk('ntp.bottomsUpLong') }],
    ['gate.maxBetIs', { n: 5, what: tk('gate.thePot') }],
    ['gate.maxBetIs', { n: 5, what: tk('gate.allYourCoins') }],
    ['gate.takesSipsPays', { n: 2, what: tk('gate.paysNothingShort') }],
    ['gate.takesSipsPays', { n: 2, what: tk('gate.zeroCoins') }],
    ['gate.paysToTable', { name: 'Ana', amount: tk('gate.halfTheirBet') }],
    ['gate.paysToTable', { name: 'Ana', amount: tk('gate.theirBet') }],
    ['gate.paysToTable', { name: 'Ana', amount: tk('gate.timesBet', { n: 3 }) }],
    ['level.flash', { level: '🔥 {lvl}', lvl: tk('level.adult') }],
    ['hint.suit', { n: 3, suit: (lang) => t('suit.hearts', [lang]), glyph: '♥' }],
  ];
  for (const [key, vars] of cases) {
    for (const langs of COMBOS) {
      const out = t(key, langs, vars);
      assert.ok(!/\{\w+\}/.test(out), `${key} ${langs}: ${out}`);
      assert.ok(!dupSlashParts(out), `${key} ${langs}: duplicate ${out}`);
      const parts = out.split(' / ');
      assert.ok(parts.length <= langs.length + (String(en[key]).includes(' / ') ? langs.length : 0), `${key} ${langs}: too many joined parts: ${out}`);
      if (langs.join() === 'zh,th' && key === 'ntp.spinsPenalty' && vars.n === 2) {
        assert.equal(out, '轉 2 次 — 每人乾杯！一口乾！ / หมุน 2 ครั้ง — หมดแก้ว! ต่อคน');
      }
    }
  }
  // hint suit in bilingual mode
  const h = hintText({ type: 'suit', suit: 'hearts', n: 3, glyph: '♥' }, ['zh', 'th']);
  assert.ok(!dupSlashParts(h), h);
  assert.equal(h.split(' / ').length, 2, h);
});

test('content phrases and cards: bilingual output has no duplicate parts', () => {
  for (const [english, rec] of Object.entries(PHRASES)) {
    for (const langs of COMBOS) {
      const out = tx(english, langs);
      assert.ok(!dupSlashParts(out), `${english} ${langs}: ${out}`);
    }
    if (rec.th) assert.ok(!/[\u4E00-\u9FFF]/.test(rec.th), rec.th);
  }
  const card = renderCardBi({ type: 'truth', text: Object.keys(PHRASES)[0] }, ['zh', 'th']);
  assert.ok(!dupSlashParts(card));
});

// v19.9: inline "(pronunciation)" clutter is gone from normal UI output
const inlinePron = (out, src) => {
  const re = /\((?=[^)]*[A-Za-z])[^)]*\)/g;
  const inOut = (String(out).match(re) || []).length;
  const inSrc = (String(src).match(re) || []).length;
  return inOut > inSrc;
};

test('v19.9: normal t() / tx() output has no inline Thai pronunciation', () => {
  const bad = [];
  for (const key of Object.keys(th)) {
    for (const langs of COMBOS) {
      const out = t(key, langs, sampleVars(en[key] + zh[key] + th[key]));
      if (inlinePron(out, en[key] + zh[key] + th[key])) bad.push(`${key} ${langs}: ${out}`);
    }
  }
  for (const [english, rec] of Object.entries(PHRASES)) {
    const out = tx(english, ['zh', 'th']);
    if (inlinePron(out, english + (rec.zh || '') + (rec.th || ''))) bad.push(`phrase ${english}: ${out}`);
  }
  assert.deepEqual(bad, []);
  assert.equal(t('ntp.sym.gourd', ['th']), 'น้ำเต้า');
  assert.equal(t('ntp.bottomsUp', ['th']), 'หมดแก้ว!');
  assert.equal(t('ntp.bottomsUpLong', ['zh', 'th']), '乾杯！一口乾！ / หมดแก้ว!');
});

test('v19.9: romanizeThai returns one clean Latin pronunciation line for results, drink calls and all 30 quotes', () => {
  assert.equal(romanizeThai('น้ำเต้า'), 'nam tao');
  assert.equal(romanizeThai('กุ้ง'), 'kung');
  assert.equal(romanizeThai('หมดแก้ว!'), 'mod kaew!');
  const samples = [
    t('ntp.tripleAll', ['th'], { name: 'Ana' }),
    `${t('ntp.match2', ['th'])} ${t('ntp.spinsPenalty', ['th'], { n: 2, p: tk('ntp.eachPen', { p: tk('ntp.bottomsUpLong') }) })}`,
    `${t('ntp.noMatch', ['th'])} ${t('ntp.rollerDrinksQuick', ['th'])}`,
    t('star.nextReveal', ['th'], { label: t('star.defaultLabel', ['th']) }),
    t('race.drink', ['th']),
    t('hunter.drinksCall', ['th']),
  ];
  for (const [english, rec] of Object.entries(PHRASES)) if (rec.th) samples.push(rec.th);
  assert.equal(DAILY_QUOTES.length, 30);
  for (const q of DAILY_QUOTES) samples.push(q.th);
  for (const s of samples) {
    if (!hasThai(s)) continue;
    const r = romanizeThai(s);
    assert.ok(r && !/[\u0E00-\u0E7F]/.test(r), `romanized: ${s} -> ${r}`);
    assert.ok(!/\n/.test(r), 'single line');
    assert.equal((r.match(/\{\w+\}/g) || []).length, (s.match(/\{\w+\}/g) || []).length, `placeholders kept as-is: ${r}`);
  }
  assert.equal(romanizeThai('Bottoms up!'), 'Bottoms up!');
});

test('English strings stay free of pronunciation and unchanged drink texts', () => {
  for (const key of Object.keys(en)) {
    if (key === 'admin.homeTh') continue;
    assert.ok(!THAI.test(t(key, ['en'])), key);
  }
  assert.equal(t('ntp.bottomsUp', ['en']), 'Bottoms up!');
  assert.equal(normalizeLangs(['zh', 'th']).join(), 'zh,th');
});

test('primary-language default player names stay within the 24-char API limit', () => {
  for (const key of ['ntp.playerDefault', 'hunter.playerDefault']) {
    for (const langs of COMBOS) {
      for (const n of [1, 4, 16]) {
        const name = t(key, [langs[0]], { n });
        assert.ok(name.length <= 24, `${key} ${langs} n=${n}: "${name}" (${name.length} chars)`);
      }
    }
  }
});

test('v19.9 exception: the 6 Nam Tao icon tiles keep inline Thai pronunciation', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../../components/nam-tao-pu-pla/NamTaoBoard.js', import.meta.url), 'utf8');
  assert.match(src, /data-tile-name>\{tileName\(sym\)\}/);
  assert.match(src, /l === 'th' \? `\$\{thName\} \(\$\{pron\}\)`/);
  const want = { gourd: 'nam tao', crab: 'pu', fish: 'pla', tiger: 'suea', chicken: 'kai', prawn: 'kung' };
  for (const [sym, p] of Object.entries(want)) {
    const thName = t(`ntp.sym.${sym}`, ['th']);
    assert.equal(romanizeThai(thName), p);
    assert.equal(`${t(`ntp.sym.${sym}`, ['zh'])} / ${thName} (${romanizeThai(thName)})`, `${t(`ntp.sym.${sym}`, ['zh'])} / ${thName} (${p})`);
  }
  assert.equal(`${t('ntp.sym.gourd', ['th'])} (${romanizeThai(t('ntp.sym.gourd', ['th']))})`, 'น้ำเต้า (nam tao)');
});

test('v20.0: Nam Tao hit/drinker stamp strings exist in every language, resolve without repeats or placeholders, and the hero keeps the ? button', async () => {
  const { readFileSync } = await import('node:fs');
  const keys = ['ntp.stampSip', 'ntp.stampSpinSip', 'ntp.stampDouble', 'ntp.stampTriple', 'ntp.stampBottoms', 'ntp.stampSipsN', 'ntp.drinksStamp'];
  for (const key of keys) {
    for (const langs of COMBOS) {
      const out = t(key, langs, { n: 2 });
      assert.ok(out && !/\{\w+\}/.test(out), `${key} ${langs}: ${out}`);
      const parts = out.split(' / ');
      assert.equal(new Set(parts).size, parts.length, `repeat ${key} ${langs}: ${out}`);
    }
  }
  const board = readFileSync(new URL('../../components/nam-tao-pu-pla/NamTaoBoard.js', import.meta.url), 'utf8');
  assert.match(board, /data-hit-hero=/);
  assert.match(board, /data-hit-stamp=/);
  assert.match(board, /<ThaiPronounceButton text=\{resultThai\} \/>/);
  assert.match(board, /data-drinker-spotlight=/);
  assert.match(board, /data-choose-flash/);
  assert.match(board, /data-tile-name>\{tileName\(sym\)\}/);
  const qs = readFileSync(new URL('../../components/nam-tao-pu-pla/QuickSpin.js', import.meta.url), 'utf8');
  assert.match(qs, /data-drinker-spotlight=/);
  assert.match(qs, /<ThaiPronounceButton text=\{`\$\{badgeThai\}/);
});
