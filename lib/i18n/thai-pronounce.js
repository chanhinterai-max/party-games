// v19.8 Thai pronunciation: every displayed Thai run gets an easy English pronunciation in parentheses,
// e.g. น้ำเต้า (nam tao), หมดแก้ว (mod kaew). Built on the vendored thai-rtgs romanizer (MIT),
// with a party-app dictionary and informal spellings that English speakers read naturally.
import { createRomanizer } from '../vendor/thai-rtgs.js';

// Informal spellings for common party words (override RTGS output).
const WORDS = {
  'หมดแก้ว': 'mod kaew',
  'แก้ว': 'kaew',
  'เกม': 'game',
  'ปาร์ตี้': 'party',
  'อะนิมอล': 'animal',
  'ปาร์ตี้อะนิมอล': 'party animal',
  'โปรไฟล์': 'profile',
  'แดชบอร์ด': 'dashboard',
  'แอลกอฮอล์': 'alcohol',
  'ช็อต': 'shot',
  'การ์ด': 'card',
  'คลิก': 'click',
  'แอป': 'app',
  'ไทย': 'thai',
  'จบ': 'jop',
  'เบิ้ล': 'boen',
  'ตอง': 'dtong',
  'ดื่ม': 'duem',
  'สวัสดี': 'sawasdee',
  'โอเค': 'okay',
  'ฮีต': 'heat',
  'วีไอพี': 'VIP',
  'คิวอาร์': 'QR',
};

let romanizer = null;
function rom(text) {
  if (!romanizer) {
    romanizer = createRomanizer({ dictionary: { ...WORDS } });
  }
  let out = romanizer.romanize(text);
  out = String(out || '')
    .replace(/kaeo/g, 'kaew')
    .replace(/aeo\b/g, 'aew')
    .replace(/\s+/g, ' ')
    .trim();
  return out;
}

const THAI = /[\u0E00-\u0E7F]/;
// A Thai run: Thai characters, plus spaces / ๆ inside the run.
const RUN = /[\u0E00-\u0E7F][\u0E00-\u0E7F\s\u0E46]*[\u0E00-\u0E7F]|[\u0E00-\u0E7F]/g;

export function hasThai(s) {
  return typeof s === 'string' && THAI.test(s);
}

/** Append "(pronunciation)" after each Thai run that does not already have one. */
export function withThaiPronunciation(s) {
  if (!hasThai(s)) return s;
  return s.replace(RUN, (run, offset, full) => {
    const after = full.slice(offset + run.length);
    const core = run.replace(/[\u0E46]/g, ' ').trim();
    let p = '';
    try { p = rom(core); } catch (e) { p = ''; }
    if (!p || THAI.test(p)) return run;
    const next = after.match(/^\s*\(([^)]*)\)/);
    if (next && next[1].trim().toLowerCase() === p.toLowerCase()) return run; // already pronounced
    return `${run} (${p})`;
  });
}
