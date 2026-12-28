var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// src/text/chars.ts
function isConsonant(ch) {
  if (!ch) return false;
  const c = ch.charCodeAt(0);
  return c >= 3585 && c <= 3630 && ch !== "\u0E24" && ch !== "\u0E26";
}
function isRuLu(ch) {
  return ch === "\u0E24" || ch === "\u0E26";
}
function isPreVowel(ch) {
  if (!ch) return false;
  const c = ch.charCodeAt(0);
  return c >= 3648 && c <= 3652;
}
function isAboveBelowVowel(ch) {
  return ch !== void 0 && "\u0E31\u0E34\u0E35\u0E36\u0E37\u0E38\u0E39\u0E47".includes(ch) && ch.length === 1;
}
function isFollowingVowel(ch) {
  return ch === "\u0E30" || ch === "\u0E32" || ch === "\u0E33" || ch === "\u0E45";
}
function isToneMark(ch) {
  if (!ch) return false;
  const c = ch.charCodeAt(0);
  return c >= 3656 && c <= 3659;
}
var KARAN = "\u0E4C";
var MAI_YAMOK = "\u0E46";
var PAIYANNOI = "\u0E2F";
function isDependentMark(ch) {
  return isAboveBelowVowel(ch) || isToneMark(ch) || isFollowingVowel(ch) || ch === KARAN;
}
function isThaiDigit(ch) {
  if (!ch) return false;
  const c = ch.charCodeAt(0);
  return c >= 3664 && c <= 3673;
}
function isThaiLetter(ch) {
  if (!ch) return false;
  const c = ch.charCodeAt(0);
  return c >= 3585 && c <= 3630 || c >= 3632 && c <= 3642 || c >= 3648 && c <= 3653 || c >= 3655 && c <= 3662;
}
function isThai(text) {
  for (const ch of text) if (isThaiLetter(ch)) return true;
  return false;
}
function thaiDigitToArabic(text) {
  return text.replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 3664));
}

// src/text/normalize.ts
var INVISIBLE = /[​-‍⁠﻿­]/g;
var PALI_MARKS = /[ฺ๎]/g;
function normalizeThai(text) {
  let s = text.normalize("NFC").replace(INVISIBLE, "").replace(PALI_MARKS, "");
  s = s.replace(/ํ([่-๋]?)า/g, "$1\u0E33");
  s = s.replace(/เเ/g, "\u0E41");
  const out = [];
  for (const ch of s) {
    const prev = out[out.length - 1];
    if (prev === ch && (isToneMark(ch) || isAboveBelowVowel(ch) || ch === "\u0E4C")) continue;
    if (isAboveBelowVowel(ch) && prev !== void 0 && (isToneMark(prev) || prev === "\u0E4C")) {
      out.splice(out.length - 1, 0, ch);
      continue;
    }
    out.push(ch);
  }
  return out.join("");
}

// src/dictionary/dictionary.ts
function parseRoman(roman) {
  return roman.trim().toLowerCase().split(/\s+/).filter(Boolean).map((w) => w.split("-").filter(Boolean));
}
var Dictionary = class {
  constructor(entries) {
    __publicField(this, "map", /* @__PURE__ */ new Map());
    __publicField(this, "root", { next: /* @__PURE__ */ new Map() });
    __publicField(this, "longest", 0);
    if (entries) this.add(entries);
  }
  /** Add or replace one entry. `roman` uses spaces between words and `-` between syllables. */
  set(thai, roman) {
    const key = normalizeThai(thai.trim());
    if (!key) throw new TypeError("Dictionary key must be a non-empty Thai word");
    const words = parseRoman(roman);
    if (words.length === 0) throw new TypeError(`Dictionary entry for "${thai}" has an empty romanization`);
    this.map.set(key, { thai: key, roman: roman.trim().toLowerCase(), words });
    this.index(key);
    return this;
  }
  add(entries) {
    const list = Symbol.iterator in entries ? entries : Object.entries(entries);
    for (const [thai, roman] of list) this.set(thai, roman);
    return this;
  }
  /** Remove a word. Returns true if this layer had it. With `hide`, also mask the word in lower layers. */
  delete(thai, hide = false) {
    const key = normalizeThai(thai.trim());
    const had = this.map.get(key) != null;
    if (hide) {
      this.map.set(key, null);
      this.index(key);
    } else {
      this.map.delete(key);
    }
    return had;
  }
  /** `undefined`: not in this layer; `null`: hidden by this layer. */
  lookup(thai) {
    return this.map.get(thai);
  }
  get(thai) {
    return this.map.get(normalizeThai(thai)) ?? void 0;
  }
  has(thai) {
    return this.get(thai) !== void 0;
  }
  get size() {
    let n = 0;
    for (const v2 of this.map.values()) if (v2) n++;
    return n;
  }
  get maxLength() {
    return this.longest;
  }
  *entries() {
    for (const [k, v2] of this.map) if (v2) yield [k, v2.roman];
  }
  toJSON() {
    return Object.fromEntries(this.entries());
  }
  /** Every key of this layer (including hidden ones) that starts at `start` in `text`, longest first. */
  matchesAt(text, start) {
    const found = [];
    let node = this.root;
    for (let i = start; i < text.length && node; i++) {
      node = node.next.get(text[i]);
      if (node?.word) found.push(node.word);
    }
    return found.reverse();
  }
  index(key) {
    let node = this.root;
    for (const ch of key) {
      let child = node.next.get(ch);
      if (!child) {
        child = { next: /* @__PURE__ */ new Map() };
        node.next.set(ch, child);
      }
      node = child;
    }
    node.word = key;
    if (key.length > this.longest) this.longest = key.length;
  }
};
var DictionaryStack = class {
  constructor(layers) {
    __publicField(this, "layers", layers);
  }
  get(thai) {
    for (const layer of this.layers) {
      const hit = layer.lookup(thai);
      if (hit !== void 0) return hit ?? void 0;
    }
    return void 0;
  }
  get maxLength() {
    return Math.max(0, ...this.layers.map((l) => l.maxLength));
  }
  /** Longest dictionary word starting at `start`, of at least `minLength` letters. */
  longestMatchAt(text, start, minLength = 1) {
    let best;
    for (const layer of this.layers) {
      for (const word of layer.matchesAt(text, start)) {
        if (word.length < minLength || best && word.length <= best.length) break;
        if (this.get(word)) {
          best = word;
          break;
        }
      }
    }
    return best;
  }
};

// src/dictionary/data/bangkok-districts.ts
var BANGKOK_DISTRICTS = {
  \u0E1E\u0E23\u0E30\u0E19\u0E04\u0E23: "phra na-khon",
  \u0E14\u0E38\u0E2A\u0E34\u0E15: "du-sit",
  \u0E2B\u0E19\u0E2D\u0E07\u0E08\u0E2D\u0E01: "nong chok",
  \u0E1A\u0E32\u0E07\u0E23\u0E31\u0E01: "bang rak",
  \u0E1A\u0E32\u0E07\u0E40\u0E02\u0E19: "bang khen",
  \u0E1A\u0E32\u0E07\u0E01\u0E30\u0E1B\u0E34: "bang ka-pi",
  \u0E1B\u0E17\u0E38\u0E21\u0E27\u0E31\u0E19: "pa-thum wan",
  \u0E1B\u0E49\u0E2D\u0E21\u0E1B\u0E23\u0E32\u0E1A\u0E28\u0E31\u0E15\u0E23\u0E39\u0E1E\u0E48\u0E32\u0E22: "pom prap sat-tru phai",
  \u0E1E\u0E23\u0E30\u0E42\u0E02\u0E19\u0E07: "phra kha-nong",
  \u0E21\u0E35\u0E19\u0E1A\u0E38\u0E23\u0E35: "min bu-ri",
  \u0E25\u0E32\u0E14\u0E01\u0E23\u0E30\u0E1A\u0E31\u0E07: "lat kra-bang",
  \u0E22\u0E32\u0E19\u0E19\u0E32\u0E27\u0E32: "yan na-wa",
  \u0E2A\u0E31\u0E21\u0E1E\u0E31\u0E19\u0E18\u0E27\u0E07\u0E28\u0E4C: "sam-phan-tha-wong",
  \u0E1E\u0E0D\u0E32\u0E44\u0E17: "pha-ya thai",
  \u0E18\u0E19\u0E1A\u0E38\u0E23\u0E35: "thon bu-ri",
  \u0E1A\u0E32\u0E07\u0E01\u0E2D\u0E01\u0E43\u0E2B\u0E0D\u0E48: "bang-kok yai",
  \u0E2B\u0E49\u0E27\u0E22\u0E02\u0E27\u0E32\u0E07: "huai khwang",
  \u0E04\u0E25\u0E2D\u0E07\u0E2A\u0E32\u0E19: "khlong san",
  \u0E15\u0E25\u0E34\u0E48\u0E07\u0E0A\u0E31\u0E19: "ta-ling chan",
  \u0E1A\u0E32\u0E07\u0E01\u0E2D\u0E01\u0E19\u0E49\u0E2D\u0E22: "bang-kok noi",
  \u0E1A\u0E32\u0E07\u0E02\u0E38\u0E19\u0E40\u0E17\u0E35\u0E22\u0E19: "bang khun thian",
  \u0E20\u0E32\u0E29\u0E35\u0E40\u0E08\u0E23\u0E34\u0E0D: "pha-si cha-roen",
  \u0E2B\u0E19\u0E2D\u0E07\u0E41\u0E02\u0E21: "nong khaem",
  \u0E23\u0E32\u0E29\u0E0E\u0E23\u0E4C\u0E1A\u0E39\u0E23\u0E13\u0E30: "rat bu-ra-na",
  \u0E1A\u0E32\u0E07\u0E1E\u0E25\u0E31\u0E14: "bang phlat",
  \u0E14\u0E34\u0E19\u0E41\u0E14\u0E07: "din daeng",
  \u0E1A\u0E36\u0E07\u0E01\u0E38\u0E48\u0E21: "bueng kum",
  \u0E2A\u0E32\u0E17\u0E23: "sa-thon",
  \u0E1A\u0E32\u0E07\u0E0B\u0E37\u0E48\u0E2D: "bang sue",
  \u0E08\u0E15\u0E38\u0E08\u0E31\u0E01\u0E23: "cha-tu-chak",
  \u0E1A\u0E32\u0E07\u0E04\u0E2D\u0E41\u0E2B\u0E25\u0E21: "bang kho laem",
  \u0E1B\u0E23\u0E30\u0E40\u0E27\u0E28: "pra-wet",
  \u0E04\u0E25\u0E2D\u0E07\u0E40\u0E15\u0E22: "khlong toei",
  \u0E2A\u0E27\u0E19\u0E2B\u0E25\u0E27\u0E07: "suan luang",
  \u0E08\u0E2D\u0E21\u0E17\u0E2D\u0E07: "chom thong",
  \u0E14\u0E2D\u0E19\u0E40\u0E21\u0E37\u0E2D\u0E07: "don mueang",
  \u0E23\u0E32\u0E0A\u0E40\u0E17\u0E27\u0E35: "rat-cha-the-wi",
  \u0E25\u0E32\u0E14\u0E1E\u0E23\u0E49\u0E32\u0E27: "lat phrao",
  \u0E27\u0E31\u0E12\u0E19\u0E32: "wat-tha-na",
  \u0E1A\u0E32\u0E07\u0E41\u0E04: "bang khae",
  \u0E2B\u0E25\u0E31\u0E01\u0E2A\u0E35\u0E48: "lak si",
  \u0E2A\u0E32\u0E22\u0E44\u0E2B\u0E21: "sai mai",
  \u0E04\u0E31\u0E19\u0E19\u0E32\u0E22\u0E32\u0E27: "khan na yao",
  \u0E2A\u0E30\u0E1E\u0E32\u0E19\u0E2A\u0E39\u0E07: "sa-phan sung",
  \u0E27\u0E31\u0E07\u0E17\u0E2D\u0E07\u0E2B\u0E25\u0E32\u0E07: "wang thong-lang",
  \u0E04\u0E25\u0E2D\u0E07\u0E2A\u0E32\u0E21\u0E27\u0E32: "khlong sam wa",
  \u0E1A\u0E32\u0E07\u0E19\u0E32: "bang na",
  \u0E17\u0E27\u0E35\u0E27\u0E31\u0E12\u0E19\u0E32: "tha-wi wat-tha-na",
  \u0E17\u0E38\u0E48\u0E07\u0E04\u0E23\u0E38: "thung khru",
  \u0E1A\u0E32\u0E07\u0E1A\u0E2D\u0E19: "bang bon"
};

// src/dictionary/data/common-words.ts
var COMMON_WORDS = {
  // irregular / one-letter words
  \u0E01\u0E47: "ko",
  \u0E13: "na",
  \u0E1A\u0E48: "bo",
  \u0E18: "tho",
  \u0E2D\u0E22\u0E48\u0E32: "ya",
  \u0E2D\u0E22\u0E39\u0E48: "yu",
  \u0E2D\u0E22\u0E48\u0E32\u0E07: "yang",
  \u0E2D\u0E22\u0E32\u0E01: "yak",
  \u0E40\u0E01\u0E35\u0E22\u0E23\u0E15\u0E34: "kiat",
  \u0E24\u0E01\u0E29\u0E4C: "roek",
  \u0E24\u0E17\u0E18\u0E34\u0E4C: "rit",
  \u0E24\u0E45\u0E29\u0E35: "rue-si",
  \u0E17\u0E24\u0E29\u0E0E\u0E35: "thrit-sa-di",
  \u0E01\u0E29\u0E31\u0E15\u0E23\u0E34\u0E22\u0E4C: "ka-sat",
  \u0E1E\u0E23\u0E32\u0E2B\u0E21\u0E13\u0E4C: "phram",
  \u0E2A\u0E32\u0E21\u0E32\u0E23\u0E16: "sa-mat",
  \u0E1B\u0E23\u0E30\u0E42\u0E22\u0E0A\u0E19\u0E4C: "pra-yot",
  \u0E1B\u0E23\u0E2D\u0E17: "pa-rot",
  \u0E41\u0E2A\u0E14\u0E07: "sa-daeng",
  \u0E40\u0E17\u0E27\u0E14\u0E32: "the-wa-da",
  \u0E17\u0E23\u0E21\u0E32\u0E19: "tho-ra-man",
  \u0E18\u0E23\u0E13\u0E35: "tho-ra-ni",
  \u0E01\u0E23\u0E13\u0E35: "ko-ra-ni",
  \u0E21\u0E23\u0E14\u0E01: "mo-ra-dok",
  \u0E01\u0E23\u0E38\u0E13\u0E32: "ka-ru-na",
  \u0E2D\u0E31\u0E28\u0E08\u0E23\u0E23\u0E22\u0E4C: "at-sa-chan",
  \u0E42\u0E17\u0E23: "tho",
  \u0E42\u0E17\u0E23\u0E28\u0E31\u0E1E\u0E17\u0E4C: "tho-ra-sap",
  \u0E42\u0E17\u0E23\u0E17\u0E31\u0E28\u0E19\u0E4C: "tho-ra-that",
  \u0E1E\u0E38\u0E17\u0E18: "phut",
  // silent final vowel (Pali/Sanskrit)
  \u0E0A\u0E32\u0E15\u0E34: "chat",
  \u0E0D\u0E32\u0E15\u0E34: "yat",
  \u0E40\u0E2B\u0E15\u0E38: "het",
  \u0E18\u0E32\u0E15\u0E38: "that",
  \u0E20\u0E39\u0E21\u0E34: "phum",
  \u0E1B\u0E23\u0E30\u0E27\u0E31\u0E15\u0E34: "pra-wat",
  \u0E2A\u0E21\u0E1A\u0E31\u0E15\u0E34: "som-bat",
  \u0E2A\u0E21\u0E21\u0E15\u0E34: "som-mut",
  // linking syllables
  \u0E1B\u0E23\u0E30\u0E27\u0E31\u0E15\u0E34\u0E28\u0E32\u0E2A\u0E15\u0E23\u0E4C: "pra-wat-ti-sat",
  \u0E20\u0E39\u0E21\u0E34\u0E28\u0E32\u0E2A\u0E15\u0E23\u0E4C: "phu-mi-sat",
  \u0E2D\u0E38\u0E1A\u0E31\u0E15\u0E34\u0E40\u0E2B\u0E15\u0E38: "u-bat-ti-het",
  \u0E27\u0E34\u0E17\u0E22\u0E32: "wit-tha-ya",
  \u0E27\u0E34\u0E17\u0E22\u0E32\u0E25\u0E31\u0E22: "wit-tha-ya-lai",
  \u0E21\u0E2B\u0E32\u0E27\u0E34\u0E17\u0E22\u0E32\u0E25\u0E31\u0E22: "ma-ha-wit-tha-ya-lai",
  \u0E27\u0E34\u0E17\u0E22\u0E32\u0E28\u0E32\u0E2A\u0E15\u0E23\u0E4C: "wit-tha-ya-sat",
  \u0E08\u0E34\u0E15\u0E27\u0E34\u0E17\u0E22\u0E32: "chit-wit-tha-ya",
  \u0E04\u0E13\u0E34\u0E15\u0E28\u0E32\u0E2A\u0E15\u0E23\u0E4C: "kha-nit-sat",
  \u0E40\u0E28\u0E23\u0E29\u0E10\u0E01\u0E34\u0E08: "set-tha-kit",
  \u0E40\u0E28\u0E23\u0E29\u0E10\u0E28\u0E32\u0E2A\u0E15\u0E23\u0E4C: "set-tha-sat",
  \u0E23\u0E31\u0E10: "rat",
  \u0E23\u0E31\u0E10\u0E1A\u0E32\u0E25: "rat-tha-ban",
  \u0E23\u0E31\u0E10\u0E21\u0E19\u0E15\u0E23\u0E35: "rat-tha-mon-tri",
  \u0E19\u0E32\u0E22\u0E01\u0E23\u0E31\u0E10\u0E21\u0E19\u0E15\u0E23\u0E35: "na-yok-rat-tha-mon-tri",
  \u0E23\u0E31\u0E10\u0E18\u0E23\u0E23\u0E21\u0E19\u0E39\u0E0D: "rat-tha-tham-ma-nun",
  \u0E23\u0E32\u0E0A\u0E01\u0E32\u0E23: "rat-cha-kan",
  \u0E23\u0E32\u0E0A\u0E27\u0E07\u0E28\u0E4C: "rat-cha-wong",
  \u0E23\u0E32\u0E0A\u0E2D\u0E32\u0E13\u0E32\u0E08\u0E31\u0E01\u0E23: "rat-cha-a-na-chak",
  \u0E1E\u0E23\u0E30\u0E23\u0E32\u0E0A\u0E27\u0E31\u0E07: "phra-rat-cha-wang",
  \u0E1E\u0E23\u0E30\u0E23\u0E32\u0E0A\u0E1A\u0E31\u0E0D\u0E0D\u0E31\u0E15\u0E34: "phra-rat-cha-ban-yat",
  \u0E1E\u0E23\u0E30\u0E1A\u0E23\u0E21\u0E21\u0E2B\u0E32\u0E23\u0E32\u0E0A\u0E27\u0E31\u0E07: "phra-bo-rom-ma-ha-rat-cha-wang",
  \u0E1E\u0E23\u0E30\u0E21\u0E2B\u0E32\u0E01\u0E29\u0E31\u0E15\u0E23\u0E34\u0E22\u0E4C: "phra-ma-ha-ka-sat",
  \u0E2A\u0E38\u0E02\u0E20\u0E32\u0E1E: "suk-kha-phap",
  \u0E04\u0E38\u0E13\u0E20\u0E32\u0E1E: "khun-na-phap",
  \u0E1C\u0E25\u0E44\u0E21\u0E49: "phon-la-mai",
  \u0E1E\u0E25\u0E40\u0E21\u0E37\u0E2D\u0E07: "phon-la-mueang",
  \u0E0A\u0E19\u0E1A\u0E17: "chon-na-bot",
  \u0E2A\u0E32\u0E18\u0E32\u0E23\u0E13\u0E30: "sa-tha-ra-na",
  \u0E2A\u0E32\u0E18\u0E32\u0E23\u0E13\u0E23\u0E31\u0E10: "sa-tha-ra-na-rat",
  \u0E1B\u0E23\u0E30\u0E0A\u0E32\u0E18\u0E34\u0E1B\u0E44\u0E15\u0E22: "pra-cha-thip-pa-tai",
  \u0E18\u0E23\u0E23\u0E21\u0E0A\u0E32\u0E15\u0E34: "tham-ma-chat",
  \u0E18\u0E23\u0E23\u0E21\u0E14\u0E32: "tham-ma-da",
  \u0E18\u0E23\u0E23\u0E21\u0E28\u0E32\u0E2A\u0E15\u0E23\u0E4C: "tham-ma-sat",
  \u0E01\u0E23\u0E23\u0E21\u0E01\u0E32\u0E23: "kam-ma-kan",
  \u0E01\u0E34\u0E08\u0E01\u0E23\u0E23\u0E21: "kit-cha-kam",
  \u0E2D\u0E38\u0E15\u0E2A\u0E32\u0E2B\u0E01\u0E23\u0E23\u0E21: "ut-sa-ha-kam",
  \u0E40\u0E01\u0E29\u0E15\u0E23: "ka-set",
  \u0E40\u0E01\u0E29\u0E15\u0E23\u0E01\u0E23: "ka-set-tra-kon",
  \u0E40\u0E01\u0E29\u0E15\u0E23\u0E28\u0E32\u0E2A\u0E15\u0E23\u0E4C: "ka-set-sat",
  \u0E27\u0E31\u0E12\u0E19\u0E18\u0E23\u0E23\u0E21: "wat-tha-na-tham",
  \u0E27\u0E23\u0E23\u0E13\u0E04\u0E14\u0E35: "wan-na-kha-di",
  \u0E27\u0E23\u0E23\u0E13\u0E01\u0E23\u0E23\u0E21: "wan-na-kam",
  \u0E28\u0E32\u0E2A\u0E19\u0E32: "sat-sa-na",
  \u0E1E\u0E38\u0E17\u0E18\u0E28\u0E32\u0E2A\u0E19\u0E32: "phut-tha-sat-sa-na",
  \u0E1E\u0E38\u0E17\u0E18\u0E28\u0E31\u0E01\u0E23\u0E32\u0E0A: "phut-tha-sak-ka-rat",
  \u0E28\u0E31\u0E01\u0E23\u0E32\u0E0A: "sak-ka-rat",
  \u0E1E\u0E23\u0E30\u0E1E\u0E38\u0E17\u0E18\u0E23\u0E39\u0E1B: "phra-phut-tha-rup",
  \u0E2D\u0E34\u0E2A\u0E25\u0E32\u0E21: "it-sa-lam",
  \u0E40\u0E17\u0E28\u0E01\u0E32\u0E25: "thet-sa-kan",
  \u0E20\u0E32\u0E1E\u0E22\u0E19\u0E15\u0E23\u0E4C: "phap-pha-yon",
  \u0E08\u0E31\u0E01\u0E23\u0E22\u0E32\u0E19: "chak-ka-yan",
  \u0E08\u0E31\u0E01\u0E23\u0E27\u0E32\u0E25: "chak-kra-wan",
  \u0E08\u0E31\u0E01\u0E23\u0E1E\u0E23\u0E23\u0E14\u0E34: "chak-kra-phat",
  \u0E08\u0E31\u0E01\u0E23\u0E35: "chak-kri",
  \u0E28\u0E34\u0E25\u0E1B\u0E30: "sin-la-pa",
  \u0E28\u0E34\u0E25\u0E1B\u0E34\u0E19: "sin-la-pin",
  \u0E28\u0E34\u0E25\u0E1B\u0E32\u0E01\u0E23: "sin-la-pa-kon",
  \u0E2D\u0E19\u0E38\u0E2A\u0E32\u0E27\u0E23\u0E35\u0E22\u0E4C: "a-nu-sa-wa-ri",
  \u0E23\u0E31\u0E15\u0E19\u0E42\u0E01\u0E2A\u0E34\u0E19\u0E17\u0E23\u0E4C: "rat-ta-na-ko-sin",
  \u0E2D\u0E22\u0E38\u0E18\u0E22\u0E32: "a-yut-tha-ya",
  \u0E2A\u0E38\u0E27\u0E23\u0E23\u0E13\u0E20\u0E39\u0E21\u0E34: "su-wan-na-phum",
  \u0E08\u0E38\u0E2C\u0E32\u0E25\u0E07\u0E01\u0E23\u0E13\u0E4C: "chu-la-long-kon",
  \u0E20\u0E39\u0E21\u0E34\u0E1E\u0E25: "phu-mi-phon",
  \u0E40\u0E22\u0E32\u0E27\u0E23\u0E32\u0E0A: "yao-wa-rat",
  \u0E23\u0E31\u0E0A\u0E14\u0E32\u0E20\u0E34\u0E40\u0E29\u0E01: "rat-cha-da-phi-sek",
  \u0E1E\u0E2B\u0E25\u0E42\u0E22\u0E18\u0E34\u0E19: "pha-hon-yo-thin",
  \u0E23\u0E32\u0E0A\u0E14\u0E33\u0E40\u0E19\u0E34\u0E19: "rat-cha-dam-noen",
  \u0E1E\u0E31\u0E17\u0E22\u0E32: "phat-tha-ya",
  \u0E2A\u0E2B\u0E23\u0E31\u0E10: "sa-ha-rat",
  \u0E40\u0E2D\u0E01\u0E2A\u0E32\u0E23: "ek-ka-san",
  \u0E18\u0E38\u0E23\u0E01\u0E34\u0E08: "thu-ra-kit",
  \u0E44\u0E1B\u0E23\u0E29\u0E13\u0E35\u0E22\u0E4C: "prai-sa-ni",
  \u0E2A\u0E23\u0E23\u0E1E\u0E2A\u0E34\u0E19\u0E04\u0E49\u0E32: "sap-pha-sin-kha",
  \u0E2B\u0E49\u0E32\u0E07\u0E2A\u0E23\u0E23\u0E1E\u0E2A\u0E34\u0E19\u0E04\u0E49\u0E32: "hang sap-pha-sin-kha",
  \u0E2A\u0E2B\u0E23\u0E31\u0E10\u0E2D\u0E40\u0E21\u0E23\u0E34\u0E01\u0E32: "sa-ha-rat a-me-ri-ka",
  // words that often start or end a compound place name; also matched inside longer words
  \u0E19\u0E04\u0E23: "na-khon",
  \u0E1B\u0E17\u0E38\u0E21: "pa-thum",
  \u0E19\u0E34\u0E04\u0E21: "ni-khom",
  \u0E2A\u0E32\u0E04\u0E23: "sa-khon",
  \u0E1E\u0E19\u0E21: "pha-nom",
  \u0E0A\u0E21\u0E1E\u0E39: "chom-phu",
  \u0E0A\u0E19\u0E30: "cha-na",
  \u0E2D\u0E32\u0E23\u0E21\u0E13\u0E4C: "a-rom",
  \u0E23\u0E21\u0E22\u0E4C: "rom",
  // compounds written as separate words
  \u0E01\u0E23\u0E38\u0E07\u0E40\u0E17\u0E1E: "krung thep",
  \u0E21\u0E2B\u0E32\u0E19\u0E04\u0E23: "ma-ha na-khon",
  \u0E21\u0E2B\u0E32\u0E0A\u0E19: "ma-ha-chon",
  \u0E21\u0E2B\u0E32\u0E23\u0E32\u0E0A: "ma-ha-rat",
  \u0E21\u0E2B\u0E32\u0E2A\u0E21\u0E38\u0E17\u0E23: "ma-ha sa-mut",
  \u0E1B\u0E23\u0E30\u0E40\u0E17\u0E28\u0E44\u0E17\u0E22: "pra-thet thai",
  \u0E20\u0E32\u0E29\u0E32\u0E44\u0E17\u0E22: "pha-sa thai",
  \u0E04\u0E19\u0E44\u0E17\u0E22: "khon thai",
  \u0E40\u0E21\u0E37\u0E2D\u0E07\u0E44\u0E17\u0E22: "mueang thai",
  \u0E02\u0E2D\u0E1A\u0E04\u0E38\u0E13: "khop khun",
  \u0E44\u0E21\u0E48\u0E40\u0E1B\u0E47\u0E19\u0E44\u0E23: "mai pen rai",
  \u0E41\u0E21\u0E48\u0E19\u0E49\u0E33: "mae nam",
  \u0E40\u0E08\u0E49\u0E32\u0E1E\u0E23\u0E30\u0E22\u0E32: "chao phra-ya",
  \u0E27\u0E31\u0E19\u0E2D\u0E32\u0E17\u0E34\u0E15\u0E22\u0E4C: "wan a-thit",
  \u0E27\u0E31\u0E19\u0E08\u0E31\u0E19\u0E17\u0E23\u0E4C: "wan chan",
  \u0E27\u0E31\u0E19\u0E2D\u0E31\u0E07\u0E04\u0E32\u0E23: "wan ang-khan",
  \u0E27\u0E31\u0E19\u0E1E\u0E38\u0E18: "wan phut",
  \u0E27\u0E31\u0E19\u0E1E\u0E24\u0E2B\u0E31\u0E2A\u0E1A\u0E14\u0E35: "wan phrue-hat-sa-bo-di",
  \u0E27\u0E31\u0E19\u0E28\u0E38\u0E01\u0E23\u0E4C: "wan suk",
  \u0E27\u0E31\u0E19\u0E40\u0E2A\u0E32\u0E23\u0E4C: "wan sao",
  // months and days
  \u0E21\u0E01\u0E23\u0E32\u0E04\u0E21: "mok-ka-ra-khom",
  \u0E01\u0E38\u0E21\u0E20\u0E32\u0E1E\u0E31\u0E19\u0E18\u0E4C: "kum-pha-phan",
  \u0E21\u0E35\u0E19\u0E32\u0E04\u0E21: "mi-na-khom",
  \u0E40\u0E21\u0E29\u0E32\u0E22\u0E19: "me-sa-yon",
  \u0E1E\u0E24\u0E29\u0E20\u0E32\u0E04\u0E21: "phruet-sa-pha-khom",
  \u0E21\u0E34\u0E16\u0E38\u0E19\u0E32\u0E22\u0E19: "mi-thu-na-yon",
  \u0E01\u0E23\u0E01\u0E0E\u0E32\u0E04\u0E21: "ka-ra-ka-da-khom",
  \u0E2A\u0E34\u0E07\u0E2B\u0E32\u0E04\u0E21: "sing-ha-khom",
  \u0E01\u0E31\u0E19\u0E22\u0E32\u0E22\u0E19: "kan-ya-yon",
  \u0E15\u0E38\u0E25\u0E32\u0E04\u0E21: "tu-la-khom",
  \u0E1E\u0E24\u0E28\u0E08\u0E34\u0E01\u0E32\u0E22\u0E19: "phruet-sa-chi-ka-yon",
  \u0E18\u0E31\u0E19\u0E27\u0E32\u0E04\u0E21: "than-wa-khom",
  \u0E1E\u0E24\u0E2B\u0E31\u0E2A\u0E1A\u0E14\u0E35: "phrue-hat-sa-bo-di",
  \u0E1E\u0E24\u0E2B\u0E31\u0E2A: "phrue-hat"
};

// src/dictionary/data/given-names.ts
var GIVEN_NAMES = {
  \u0E40\u0E01\u0E29\u0E21: "ka-sem",
  \u0E40\u0E08\u0E29\u0E0E\u0E32: "chet-sa-da",
  \u0E08\u0E23\u0E31\u0E2A: "cha-rat",
  \u0E19\u0E34\u0E15\u0E22\u0E32: "nit-ta-ya",
  \u0E27\u0E32\u0E2A\u0E19\u0E32: "wat-sa-na",
  \u0E42\u0E0A\u0E15\u0E34: "chot",
  \u0E1E\u0E31\u0E0A\u0E23\u0E35: "phat-cha-ri",
  \u0E25\u0E20\u0E31\u0E2A\u0E23\u0E14\u0E32: "la-phat-sa-ra-da",
  \u0E1A\u0E38\u0E29\u0E1A\u0E32: "but-sa-ba",
  \u0E1A\u0E38\u0E2A\u0E14\u0E35: "but-sa-di",
  \u0E2D\u0E19\u0E38\u0E0A\u0E32: "a-nu-cha",
  \u0E1B\u0E34\u0E22\u0E30: "pi-ya",
  \u0E1B\u0E34\u0E22\u0E30\u0E27\u0E23\u0E23\u0E13: "pi-ya-wan",
  \u0E1B\u0E34\u0E22\u0E27\u0E31\u0E12\u0E19\u0E4C: "pi-ya-wat",
  \u0E1B\u0E23\u0E30\u0E20\u0E32\u0E2A: "pra-phat",
  \u0E2A\u0E38\u0E19\u0E17\u0E23: "sun-thon",
  \u0E2A\u0E21\u0E28\u0E31\u0E01\u0E14\u0E34\u0E4C: "som-sak",
  \u0E40\u0E1E\u0E47\u0E0D\u0E28\u0E23\u0E35: "phen-si"
};
var NAME_PARTS = {
  \u0E2A\u0E01\u0E38\u0E25: "sa-kun",
  \u0E15\u0E23\u0E30\u0E01\u0E39\u0E25: "tra-kun",
  \u0E2A\u0E27\u0E31\u0E2A\u0E14\u0E34\u0E4C: "sa-wat",
  \u0E09\u0E31\u0E15\u0E23: "chat",
  \u0E2D\u0E38\u0E14\u0E21: "u-dom",
  \u0E27\u0E38\u0E12\u0E34: "wut",
  \u0E1E\u0E23\u0E2B\u0E21: "phrom",
  \u0E41\u0E2A\u0E27\u0E07: "sa-waeng",
  \u0E40\u0E2A\u0E27\u0E01: "sa-wek",
  \u0E40\u0E25\u0E02: "lek",
  \u0E08\u0E31\u0E19\u0E17\u0E23\u0E32: "chan-thra",
  \u0E0A\u0E31\u0E0A\u0E27\u0E32\u0E25: "chat-cha-wan",
  \u0E08\u0E23\u0E31\u0E25: "cha-ran",
  \u0E20\u0E34\u0E23\u0E21\u0E22\u0E4C: "phi-rom",
  \u0E21\u0E13\u0E35: "ma-ni",
  \u0E28\u0E23\u0E35: "si",
  \u0E14\u0E38\u0E29\u0E0E\u0E35: "dut-sa-di",
  \u0E01\u0E19\u0E01: "ka-nok",
  \u0E1E\u0E07\u0E28\u0E4C: "phong",
  \u0E1E\u0E07\u0E29\u0E4C: "phong",
  \u0E02\u0E08\u0E23: "kha-chon",
  \u0E0A\u0E19\u0E01: "cha-nok",
  \u0E0A\u0E19\u0E21\u0E4C: "chon",
  \u0E22\u0E38\u0E17\u0E18: "yut",
  \u0E13\u0E23\u0E07\u0E04\u0E4C: "na-rong",
  \u0E1E\u0E34\u0E29\u0E13\u0E38: "phit-sa-nu",
  \u0E2A\u0E27\u0E23\u0E23\u0E04\u0E4C: "sa-wan",
  \u0E40\u0E01\u0E15\u0E38: "ket",
  \u0E40\u0E19\u0E23\u0E21\u0E34\u0E15: "ne-ra-mit",
  \u0E40\u0E19\u0E23\u0E21\u0E34\u0E15\u0E23: "ne-ra-mit"
};

// src/dictionary/data/provinces.ts
var PROVINCES = {
  \u0E01\u0E23\u0E38\u0E07\u0E40\u0E17\u0E1E\u0E21\u0E2B\u0E32\u0E19\u0E04\u0E23: "krung thep ma-ha na-khon",
  \u0E01\u0E23\u0E30\u0E1A\u0E35\u0E48: "kra-bi",
  \u0E01\u0E32\u0E0D\u0E08\u0E19\u0E1A\u0E38\u0E23\u0E35: "kan-cha-na-bu-ri",
  \u0E01\u0E32\u0E2C\u0E2A\u0E34\u0E19\u0E18\u0E38\u0E4C: "ka-la-sin",
  \u0E01\u0E33\u0E41\u0E1E\u0E07\u0E40\u0E1E\u0E0A\u0E23: "kam-phaeng phet",
  \u0E02\u0E2D\u0E19\u0E41\u0E01\u0E48\u0E19: "khon kaen",
  \u0E08\u0E31\u0E19\u0E17\u0E1A\u0E38\u0E23\u0E35: "chan-tha-bu-ri",
  \u0E09\u0E30\u0E40\u0E0A\u0E34\u0E07\u0E40\u0E17\u0E23\u0E32: "cha-choeng-sao",
  \u0E0A\u0E25\u0E1A\u0E38\u0E23\u0E35: "chon bu-ri",
  \u0E0A\u0E31\u0E22\u0E19\u0E32\u0E17: "chai nat",
  \u0E0A\u0E31\u0E22\u0E20\u0E39\u0E21\u0E34: "chai-ya-phum",
  \u0E0A\u0E38\u0E21\u0E1E\u0E23: "chum-phon",
  \u0E40\u0E0A\u0E35\u0E22\u0E07\u0E23\u0E32\u0E22: "chiang rai",
  \u0E40\u0E0A\u0E35\u0E22\u0E07\u0E43\u0E2B\u0E21\u0E48: "chiang mai",
  \u0E15\u0E23\u0E31\u0E07: "trang",
  \u0E15\u0E23\u0E32\u0E14: "trat",
  \u0E15\u0E32\u0E01: "tak",
  \u0E19\u0E04\u0E23\u0E19\u0E32\u0E22\u0E01: "na-khon na-yok",
  \u0E19\u0E04\u0E23\u0E1B\u0E10\u0E21: "na-khon pa-thom",
  \u0E19\u0E04\u0E23\u0E1E\u0E19\u0E21: "na-khon pha-nom",
  \u0E19\u0E04\u0E23\u0E23\u0E32\u0E0A\u0E2A\u0E35\u0E21\u0E32: "na-khon rat-cha-si-ma",
  \u0E19\u0E04\u0E23\u0E28\u0E23\u0E35\u0E18\u0E23\u0E23\u0E21\u0E23\u0E32\u0E0A: "na-khon si tham-ma-rat",
  \u0E19\u0E04\u0E23\u0E2A\u0E27\u0E23\u0E23\u0E04\u0E4C: "na-khon sa-wan",
  \u0E19\u0E19\u0E17\u0E1A\u0E38\u0E23\u0E35: "non-tha-bu-ri",
  \u0E19\u0E23\u0E32\u0E18\u0E34\u0E27\u0E32\u0E2A: "na-ra-thi-wat",
  \u0E19\u0E48\u0E32\u0E19: "nan",
  \u0E1A\u0E36\u0E07\u0E01\u0E32\u0E2C: "bueng kan",
  \u0E1A\u0E38\u0E23\u0E35\u0E23\u0E31\u0E21\u0E22\u0E4C: "bu-ri ram",
  \u0E1B\u0E17\u0E38\u0E21\u0E18\u0E32\u0E19\u0E35: "pa-thum tha-ni",
  \u0E1B\u0E23\u0E30\u0E08\u0E27\u0E1A\u0E04\u0E35\u0E23\u0E35\u0E02\u0E31\u0E19\u0E18\u0E4C: "pra-chuap khi-ri khan",
  \u0E1B\u0E23\u0E32\u0E08\u0E35\u0E19\u0E1A\u0E38\u0E23\u0E35: "pra-chin bu-ri",
  \u0E1B\u0E31\u0E15\u0E15\u0E32\u0E19\u0E35: "pat-ta-ni",
  \u0E1E\u0E23\u0E30\u0E19\u0E04\u0E23\u0E28\u0E23\u0E35\u0E2D\u0E22\u0E38\u0E18\u0E22\u0E32: "phra na-khon si a-yut-tha-ya",
  \u0E1E\u0E30\u0E40\u0E22\u0E32: "pha-yao",
  \u0E1E\u0E31\u0E07\u0E07\u0E32: "phang-nga",
  \u0E1E\u0E31\u0E17\u0E25\u0E38\u0E07: "phat-tha-lung",
  \u0E1E\u0E34\u0E08\u0E34\u0E15\u0E23: "phi-chit",
  \u0E1E\u0E34\u0E29\u0E13\u0E38\u0E42\u0E25\u0E01: "phit-sa-nu-lok",
  \u0E40\u0E1E\u0E0A\u0E23\u0E1A\u0E38\u0E23\u0E35: "phet-cha-bu-ri",
  \u0E40\u0E1E\u0E0A\u0E23\u0E1A\u0E39\u0E23\u0E13\u0E4C: "phet-cha-bun",
  \u0E41\u0E1E\u0E23\u0E48: "phrae",
  \u0E20\u0E39\u0E40\u0E01\u0E47\u0E15: "phu-ket",
  \u0E21\u0E2B\u0E32\u0E2A\u0E32\u0E23\u0E04\u0E32\u0E21: "ma-ha sa-ra-kham",
  \u0E21\u0E38\u0E01\u0E14\u0E32\u0E2B\u0E32\u0E23: "muk-da-han",
  \u0E41\u0E21\u0E48\u0E2E\u0E48\u0E2D\u0E07\u0E2A\u0E2D\u0E19: "mae hong son",
  \u0E22\u0E42\u0E2A\u0E18\u0E23: "ya-so-thon",
  \u0E22\u0E30\u0E25\u0E32: "ya-la",
  \u0E23\u0E49\u0E2D\u0E22\u0E40\u0E2D\u0E47\u0E14: "roi et",
  \u0E23\u0E30\u0E19\u0E2D\u0E07: "ra-nong",
  \u0E23\u0E30\u0E22\u0E2D\u0E07: "ra-yong",
  \u0E23\u0E32\u0E0A\u0E1A\u0E38\u0E23\u0E35: "rat-cha-bu-ri",
  \u0E25\u0E1E\u0E1A\u0E38\u0E23\u0E35: "lop bu-ri",
  \u0E25\u0E33\u0E1B\u0E32\u0E07: "lam-pang",
  \u0E25\u0E33\u0E1E\u0E39\u0E19: "lam-phun",
  \u0E40\u0E25\u0E22: "loei",
  \u0E28\u0E23\u0E35\u0E2A\u0E30\u0E40\u0E01\u0E29: "si sa ket",
  \u0E2A\u0E01\u0E25\u0E19\u0E04\u0E23: "sa-kon na-khon",
  \u0E2A\u0E07\u0E02\u0E25\u0E32: "song-khla",
  \u0E2A\u0E15\u0E39\u0E25: "sa-tun",
  \u0E2A\u0E21\u0E38\u0E17\u0E23\u0E1B\u0E23\u0E32\u0E01\u0E32\u0E23: "sa-mut pra-kan",
  \u0E2A\u0E21\u0E38\u0E17\u0E23\u0E2A\u0E07\u0E04\u0E23\u0E32\u0E21: "sa-mut song-khram",
  \u0E2A\u0E21\u0E38\u0E17\u0E23\u0E2A\u0E32\u0E04\u0E23: "sa-mut sa-khon",
  \u0E2A\u0E23\u0E30\u0E41\u0E01\u0E49\u0E27: "sa kaeo",
  \u0E2A\u0E23\u0E30\u0E1A\u0E38\u0E23\u0E35: "sa-ra-bu-ri",
  \u0E2A\u0E34\u0E07\u0E2B\u0E4C\u0E1A\u0E38\u0E23\u0E35: "sing bu-ri",
  \u0E2A\u0E38\u0E42\u0E02\u0E17\u0E31\u0E22: "su-kho-thai",
  \u0E2A\u0E38\u0E1E\u0E23\u0E23\u0E13\u0E1A\u0E38\u0E23\u0E35: "su-phan bu-ri",
  \u0E2A\u0E38\u0E23\u0E32\u0E29\u0E0E\u0E23\u0E4C\u0E18\u0E32\u0E19\u0E35: "su-rat tha-ni",
  \u0E2A\u0E38\u0E23\u0E34\u0E19\u0E17\u0E23\u0E4C: "su-rin",
  \u0E2B\u0E19\u0E2D\u0E07\u0E04\u0E32\u0E22: "nong khai",
  \u0E2B\u0E19\u0E2D\u0E07\u0E1A\u0E31\u0E27\u0E25\u0E33\u0E20\u0E39: "nong bua lam phu",
  \u0E2D\u0E48\u0E32\u0E07\u0E17\u0E2D\u0E07: "ang thong",
  \u0E2D\u0E33\u0E19\u0E32\u0E08\u0E40\u0E08\u0E23\u0E34\u0E0D: "am-nat cha-roen",
  \u0E2D\u0E38\u0E14\u0E23\u0E18\u0E32\u0E19\u0E35: "u-don tha-ni",
  \u0E2D\u0E38\u0E15\u0E23\u0E14\u0E34\u0E15\u0E16\u0E4C: "ut-ta-ra-dit",
  \u0E2D\u0E38\u0E17\u0E31\u0E22\u0E18\u0E32\u0E19\u0E35: "u-thai tha-ni",
  \u0E2D\u0E38\u0E1A\u0E25\u0E23\u0E32\u0E0A\u0E18\u0E32\u0E19\u0E35: "u-bon rat-cha-tha-ni"
};

// src/dictionary/builtin.ts
var builtin;
function getBuiltinDictionary() {
  builtin ?? (builtin = new Dictionary({ ...NAME_PARTS, ...GIVEN_NAMES, ...COMMON_WORDS, ...BANGKOK_DISTRICTS, ...PROVINCES }));
  return builtin;
}
var BUILTIN_SOURCES = { provinces: PROVINCES, bangkokDistricts: BANGKOK_DISTRICTS, commonWords: COMMON_WORDS, givenNames: GIVEN_NAMES, nameParts: NAME_PARTS };

// src/format/casing.ts
function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function applyCase(text, style, separator) {
  switch (style) {
    case "upper":
      return text.toUpperCase();
    case "title": {
      const lower = text.toLowerCase();
      if (separator && separator !== " ") return lower.split(separator).map(capitalize).join(separator);
      return lower.replace(/(^|\s)(\p{L})/gu, (_, sp, ch) => sp + ch.toUpperCase());
    }
    default:
      return text.toLowerCase();
  }
}

// src/format/join.ts
var VOWEL_START = /^[aeiou]/;
var VOWEL_END = /[aeiou]$/;
function needsHyphen(prev, next) {
  if (!prev || !next) return false;
  return VOWEL_START.test(next) || VOWEL_END.test(prev) && next.startsWith("ng");
}
function joinSyllables(syllables, separator, hyphenateAmbiguous) {
  let out = "";
  let prev = "";
  for (const syl of syllables) {
    if (!syl) continue;
    if (prev) out += hyphenateAmbiguous && separator === "" && needsHyphen(prev, syl) ? "-" : separator;
    out += syl;
    prev = syl;
  }
  return out;
}

// src/options.ts
var DEFAULT_OPTIONS = Object.freeze({
  case: "lower",
  wordSeparator: " ",
  syllableSeparator: "",
  hyphenateAmbiguous: true,
  thaiDigits: "arabic",
  maiYamok: "repeat",
  paiyannoi: "drop",
  keepNonThai: true,
  useBuiltinDictionary: true,
  segmenter: "intl",
  detectNames: true,
  dictionary: void 0
});
var ALLOWED = {
  case: ["lower", "upper", "title", "sentence"],
  thaiDigits: ["arabic", "keep"],
  maiYamok: ["repeat", "keep", "drop"],
  paiyannoi: ["drop", "keep"],
  segmenter: ["intl", "dictionary", "none"]
};
function check(key, value) {
  if (value === void 0) return;
  if (key === "segmenter" && typeof value === "function") return;
  if (!ALLOWED[key].includes(value)) {
    throw new TypeError(`Invalid option ${key}: ${JSON.stringify(value)}. Expected one of ${ALLOWED[key].join(", ")}`);
  }
}
function resolveOptions(...layers) {
  const out = { ...DEFAULT_OPTIONS };
  for (const layer of layers) {
    if (!layer) continue;
    for (const key of Object.keys(ALLOWED)) check(key, layer[key]);
    for (const [k, v2] of Object.entries(layer)) {
      if (v2 === void 0) continue;
      if (k === "dictionary") {
        out.dictionary = { ...out.dictionary ?? {}, ...v2 };
      } else if (k in DEFAULT_OPTIONS) {
        out[k] = v2;
      }
    }
  }
  return out;
}

// src/segment/segmenter.ts
var intlSegmenter;
function getIntlSegmenter() {
  if (intlSegmenter === void 0) {
    const Ctor = Intl.Segmenter;
    intlSegmenter = Ctor ? new Ctor("th", { granularity: "word" }) : null;
  }
  return intlSegmenter;
}
function hasIntlSegmenter() {
  return getIntlSegmenter() !== null;
}
var MAX_MERGE = 8;
function mergeWithDictionary(segments, dict) {
  const out = [];
  for (let i = 0; i < segments.length; ) {
    let taken = 1;
    let joined = segments[i];
    let acc = joined;
    for (let j = i + 1; j < Math.min(segments.length, i + MAX_MERGE); j++) {
      acc += segments[j];
      if (acc.length > dict.maxLength) break;
      if (dict.get(acc)) {
        joined = acc;
        taken = j - i + 1;
      }
    }
    out.push(joined);
    i += taken;
  }
  return out;
}
function canStartWord(text, i) {
  return !isDependentMark(text[i]) && !isPreVowel(text[i - 1]);
}
function segmentByDictionary(run, dict) {
  const out = [];
  let pending = "";
  for (let i = 0; i < run.length; ) {
    const match = canStartWord(run, i) ? dict.longestMatchAt(run, i, 2) : void 0;
    const end = match ? i + match.length : 0;
    if (match && canStartWord(run, end)) {
      if (pending) out.push(pending);
      pending = "";
      out.push(match);
      i = end;
    } else {
      pending += run[i];
      i++;
    }
  }
  if (pending) out.push(pending);
  return out;
}
var MAX_GROUP = 4;
var JOIN_PENALTY = 1;
var FRAGMENT_COST = 40;
function rejoinFragments(segments, wordCost) {
  const n = segments.length;
  const fragment = segments.map((s) => wordCost(s) >= FRAGMENT_COST);
  const best = new Array(n + 1).fill(Infinity);
  const from = new Array(n + 1).fill(0);
  best[0] = 0;
  for (let i = 0; i < n; i++) {
    let word = "";
    let hasFragment = false;
    for (let k = 1; k <= MAX_GROUP && i + k <= n; k++) {
      word += segments[i + k - 1];
      hasFragment || (hasFragment = fragment[i + k - 1]);
      if (k > 1 && !hasFragment) continue;
      const total = best[i] + wordCost(word) + JOIN_PENALTY * (k - 1);
      if (total < best[i + k]) {
        best[i + k] = total;
        from[i + k] = i;
      }
    }
  }
  const out = [];
  for (let at = n; at > 0; at = from[at]) out.push(segments.slice(from[at], at).join(""));
  return out.reverse();
}
function segmentThai(run, mode, dict, wordCost) {
  if (typeof mode === "function") {
    const parts = mode(run).filter((p) => p.length > 0);
    return parts.join("") === run ? parts : [run];
  }
  if (mode === "none") return [run];
  if (mode === "intl") {
    const seg = getIntlSegmenter();
    if (seg) {
      const segments = mergeWithDictionary([...seg.segment(run)].map((s) => s.segment), dict);
      return wordCost && segments.length > 1 ? rejoinFragments(segments, wordCost) : segments;
    }
  }
  return segmentByDictionary(run, dict);
}

// src/syllable/costs.ts
var COST = {
  /** Every syllable — among equal readings, fewer syllables win. */
  syllable: 1,
  falseCluster: 2,
  /** Clusters that occur only in loanwords: บร บล ดร ฟร ฟล (บริษัท is bo-ri-sat, not bri-sat). */
  loanCluster: 3,
  /** ทร read as s (ทราย sai, กระทรวง krasuang). */
  thorRorS: 3,
  /** ทร read as thr (นิทรา nithra). */
  thorRorThr: 4,
  /** ไ-ย with a silent ย (ไทย thai). */
  silentYo: 3,
  /** ว as the vowel ua (สวน suan, ขวด khuat). */
  woVowel: 5,
  /** Mai taikhu alone (ก็ ko). */
  maiTaikhuO: 5,
  /** Inferred o in a closed syllable (คน khon). */
  implicitO: 10,
  /** ร written after a final but not read (จักร chak, เพชร phet). Allowed only after a written vowel. */
  silentRor: 8,
  /** A final written with ิ/ุ that is not read (ปฏิวัติ -wat). Pricier than reading the vowel, unless the vowel before needs a final. */
  silentFinalVowel: 12,
  /** Inferred a in an open syllable (ถนน tha-non). */
  implicitA: 20,
  /** Extra for an inferred a after the first syllable — inside a word it is usually a Pali/Sanskrit linking vowel only a dictionary can predict. */
  implicitAMidWord: 5,
  /** Extra for an inferred a at the end of a word — Thai writes word-final a as ะ. */
  implicitAWordEnd: 30,
  /** Extra for an inferred a after a true cluster — such syllables are written with ะ (ประ, กระ). */
  implicitAAfterCluster: 10,
  /**
   * An inferred-vowel syllable that starts with a letter the previous open syllable could have taken as its final.
   * Thai spelling usually means the letter closes the previous syllable: โรง|พ|ยา|บาล, not โร|งพ|ยา|บาล.
   */
  implicitAfterOpen: 20,
  /**
   * A Pali/Sanskrit combining form read as a unit (ธน|กฤต tha-na-krit). Negative: a known stem is strong
   * evidence, and the rest of the word is a new morpheme that often starts with an inferred a (ภัทร|กมล).
   * Only stems that are safe to prefer are listed in combining-forms.ts.
   */
  combiningForm: -20,
  /**
   * Extra for a consonant read with an inferred a before a pre-vowel that belongs to the next consonant
   * (เสด็จ sa-det, เฉพาะ cha-pho). High enough that a plain two-syllable reading (โสภณ so-phon) still wins.
   */
  leadingConsonant: 15,
  /** Lower extra when the second consonant is a sonorant, the classic อักษรนำ pattern (เสนอ, โฉนด, แสวง, เอนก). */
  leadingConsonantSonorant: 8,
  /** A built-in dictionary word inside a longer word (เดือน|จรัส), on top of its syllables. Slightly preferred. */
  inWordDictionary: -3,
  /** A karan silencing two consonants after a final (ศาสตร์ sat); see withTail. */
  twoSilentKaran: 12,
  /** ฤ / ฦ syllables. */
  ruLu: 2,
  /** One letter transcribed alone because nothing else parses. */
  fallback: 100
};

// src/transcribe/tables.ts
var INITIAL = {
  \u0E01: "k",
  \u0E02: "kh",
  \u0E03: "kh",
  \u0E04: "kh",
  \u0E05: "kh",
  \u0E06: "kh",
  \u0E07: "ng",
  \u0E08: "ch",
  \u0E09: "ch",
  \u0E0A: "ch",
  \u0E0C: "ch",
  \u0E0B: "s",
  \u0E28: "s",
  \u0E29: "s",
  \u0E2A: "s",
  \u0E0D: "y",
  \u0E22: "y",
  \u0E0E: "d",
  \u0E14: "d",
  \u0E0F: "t",
  \u0E15: "t",
  \u0E10: "th",
  \u0E11: "th",
  \u0E12: "th",
  \u0E16: "th",
  \u0E17: "th",
  \u0E18: "th",
  \u0E13: "n",
  \u0E19: "n",
  \u0E1A: "b",
  \u0E1B: "p",
  \u0E1C: "ph",
  \u0E1E: "ph",
  \u0E20: "ph",
  \u0E1D: "f",
  \u0E1F: "f",
  \u0E21: "m",
  \u0E23: "r",
  \u0E25: "l",
  \u0E2C: "l",
  \u0E27: "w",
  \u0E2B: "h",
  \u0E2E: "h",
  \u0E2D: ""
};
var FINAL = {
  \u0E01: "k",
  \u0E02: "k",
  \u0E03: "k",
  \u0E04: "k",
  \u0E05: "k",
  \u0E06: "k",
  \u0E07: "ng",
  \u0E08: "t",
  \u0E0A: "t",
  \u0E0B: "t",
  \u0E0C: "t",
  \u0E0E: "t",
  \u0E0F: "t",
  \u0E10: "t",
  \u0E11: "t",
  \u0E12: "t",
  \u0E14: "t",
  \u0E15: "t",
  \u0E16: "t",
  \u0E17: "t",
  \u0E18: "t",
  \u0E28: "t",
  \u0E29: "t",
  \u0E2A: "t",
  \u0E0D: "n",
  \u0E13: "n",
  \u0E19: "n",
  \u0E23: "n",
  \u0E25: "n",
  \u0E2C: "n",
  \u0E1A: "p",
  \u0E1B: "p",
  \u0E1E: "p",
  \u0E1F: "p",
  \u0E20: "p",
  \u0E21: "m",
  \u0E22: "i",
  \u0E27: "o"
};
var TRUE_CLUSTERS = /* @__PURE__ */ new Set([
  "\u0E01\u0E23",
  "\u0E01\u0E25",
  "\u0E01\u0E27",
  "\u0E02\u0E23",
  "\u0E02\u0E25",
  "\u0E02\u0E27",
  "\u0E04\u0E23",
  "\u0E04\u0E25",
  "\u0E04\u0E27",
  "\u0E15\u0E23",
  "\u0E1B\u0E23",
  "\u0E1B\u0E25",
  "\u0E1E\u0E23",
  "\u0E1E\u0E25",
  "\u0E1C\u0E25",
  ...["\u0E1A\u0E23", "\u0E1A\u0E25", "\u0E14\u0E23", "\u0E1F\u0E23", "\u0E1F\u0E25"]
]);
var LOAN_CLUSTERS = /* @__PURE__ */ new Set(["\u0E1A\u0E23", "\u0E1A\u0E25", "\u0E14\u0E23", "\u0E1F\u0E23", "\u0E1F\u0E25"]);
var FALSE_CLUSTERS = /* @__PURE__ */ new Set(["\u0E08\u0E23", "\u0E0B\u0E23", "\u0E28\u0E23", "\u0E2A\u0E23"]);
var LEADING_H_TARGETS = /* @__PURE__ */ new Set(["\u0E07", "\u0E0D", "\u0E19", "\u0E21", "\u0E22", "\u0E23", "\u0E25", "\u0E27"]);
var NOT_FINAL = /* @__PURE__ */ new Set(["\u0E09", "\u0E1C", "\u0E1D", "\u0E2B", "\u0E2D", "\u0E2E"]);
var VOWELS = {
  "-\u0E30": "a",
  "-\u0E31": "a",
  "-\u0E32": "a",
  "-\u0E33": "am",
  "\u0E23\u0E23": "a / an",
  "-\u0E34": "i",
  "-\u0E35": "i",
  "-\u0E36": "ue",
  "-\u0E37": "ue",
  "-\u0E37\u0E2D": "ue",
  "-\u0E38": "u",
  "-\u0E39": "u",
  "\u0E40-\u0E30": "e",
  "\u0E40-\u0E47": "e",
  "\u0E40-": "e",
  "\u0E41-\u0E30": "ae",
  "\u0E41-\u0E47": "ae",
  "\u0E41-": "ae",
  "\u0E42-\u0E30": "o",
  "\u0E42-": "o",
  "\u0E40-\u0E32\u0E30": "o",
  "-\u0E2D": "o",
  "-\u0E47\u0E2D": "o",
  "(implicit, closed)": "o",
  "(implicit, open)": "a",
  "\u0E40-\u0E2D\u0E30": "oe",
  "\u0E40-\u0E2D": "oe",
  "\u0E40-\u0E34": "oe",
  "\u0E40-\u0E35\u0E22\u0E30": "ia",
  "\u0E40-\u0E35\u0E22": "ia",
  "\u0E40-\u0E37\u0E2D\u0E30": "uea",
  "\u0E40-\u0E37\u0E2D": "uea",
  "-\u0E31\u0E27\u0E30": "ua",
  "-\u0E31\u0E27": "ua",
  "-\u0E27-": "ua",
  "\u0E43-": "ai",
  "\u0E44-": "ai",
  "\u0E44-\u0E22": "ai",
  "-\u0E31\u0E22": "ai",
  "-\u0E32\u0E22": "ai",
  "\u0E40-\u0E32": "ao",
  "-\u0E32\u0E27": "ao",
  "-\u0E38\u0E22": "ui",
  "\u0E42-\u0E22": "oi",
  "-\u0E2D\u0E22": "oi",
  "\u0E40-\u0E22": "oei",
  "-\u0E27\u0E22": "uai",
  "\u0E40-\u0E37\u0E2D\u0E22": "ueai",
  "-\u0E34\u0E27": "io",
  "\u0E40-\u0E47\u0E27": "eo",
  "\u0E40-\u0E27": "eo",
  "\u0E41-\u0E47\u0E27": "aeo",
  "\u0E41-\u0E27": "aeo",
  "\u0E40-\u0E35\u0E22\u0E27": "iao",
  "\u0E24": "rue / ri",
  "\u0E24\u0E45": "rue",
  "\u0E26": "lue",
  "\u0E26\u0E45": "lue"
};
function withFinalYo(vowel) {
  if (vowel === "e") return "oei";
  return vowel.endsWith("i") ? vowel : `${vowel}i`;
}
function withFinalWo(vowel) {
  return vowel.endsWith("o") ? vowel : `${vowel}o`;
}
var RU_AS_RUE_AFTER = /* @__PURE__ */ new Set(["\u0E04", "\u0E1E", "\u0E2B"]);
var RU_AS_ARUE_AFTER = /* @__PURE__ */ new Set(["\u0E19", "\u0E13", "\u0E21"]);
var RTGS_TABLES = {
  initial: INITIAL,
  final: FINAL,
  vowels: VOWELS,
  trueClusters: [...TRUE_CLUSTERS],
  falseClusters: [...FALSE_CLUSTERS],
  leadingH: [...LEADING_H_TARGETS].map((c) => `\u0E2B${c}`)
};

// src/syllable/codas.ts
var CLOSES_WITH_WO = /* @__PURE__ */ new Set(["a", "i", "e", "ae", "ia"]);
function karanTail(w, r, afterFinal) {
  if (!isConsonant(w[r]) && !isRuLu(w[r])) return 0;
  const a = w[r + 1];
  if (a === KARAN) return 2;
  if ((a === "\u0E34" || a === "\u0E38") && w[r + 2] === KARAN) return 3;
  if (!afterFinal || !isConsonant(a)) return 0;
  const b = w[r + 2];
  if (b === KARAN) return 3;
  if ((b === "\u0E34" || b === "\u0E38") && w[r + 3] === KARAN) return 4;
  return 0;
}
function withTail(w, coda) {
  const len = karanTail(w, coda.end, coda.final !== "");
  if (!len) return coda;
  const twoSilent = isConsonant(w[coda.end + 1]);
  return {
    ...coda,
    silent: coda.silent + w.slice(coda.end, coda.end + len),
    end: coda.end + len,
    cost: coda.cost + (twoSilent ? COST.twoSilentKaran : 0),
    rules: [...coda.rules, "karan"]
  };
}
function codasAt(w, p, mode, writtenVowel = true) {
  const out = [];
  if (mode !== "required") out.push({ final: "", silent: "", end: p, cost: 0, rules: [] });
  if (mode !== "none") {
    let q = p;
    let silent = "";
    const rules = [];
    if (isConsonant(w[q]) && w[q + 1] === KARAN && isConsonant(w[q + 2])) {
      silent = w.slice(q, q + 2);
      rules.push("karan");
      q += 2;
    }
    const f = w[q];
    const rorHan = f === "\u0E23" && w[q + 1] === "\u0E23" && !isDependentMark(w[q + 2]);
    if (f !== void 0 && isConsonant(f) && !NOT_FINAL.has(f) && FINAL[f] !== void 0 && !isDependentMark(w[q + 1]) && !rorHan) {
      out.push({ final: f, silent, end: q + 1, cost: 0, rules });
      if (writtenVowel && w[q + 1] === "\u0E23" && !isDependentMark(w[q + 2])) {
        out.push({ final: f, silent: `${silent}\u0E23`, end: q + 2, cost: COST.silentRor, rules: [...rules, "silent-ror"] });
      }
    }
    const mute = w[q + 1];
    if (writtenVowel && f !== void 0 && isConsonant(f) && !NOT_FINAL.has(f) && FINAL[f] !== void 0 && (mute === "\u0E34" || mute === "\u0E38") && !isDependentMark(w[q + 2])) {
      out.push({ final: f, silent: `${silent}${mute}`, end: q + 2, cost: COST.silentFinalVowel, rules: [...rules, "silent-vowel"] });
    }
  }
  return out.map((c) => withTail(w, c));
}
function assemble(start, initial, vowel, coda, mode, baseCost, rules) {
  let finalRoman = "";
  if (coda.final === "\u0E22" || coda.final === "\u0E27") {
    if (vowel.implicit || coda.final === "\u0E27" && !CLOSES_WITH_WO.has(vowel.roman)) return void 0;
    const merged = coda.final === "\u0E22" ? withFinalYo(vowel.roman) : withFinalWo(vowel.roman);
    if (merged.startsWith(vowel.roman)) {
      finalRoman = merged.slice(vowel.roman.length);
    } else {
      vowel = { ...vowel, roman: merged.slice(0, -1) };
      finalRoman = merged.slice(-1);
    }
  } else if (coda.final) {
    finalRoman = FINAL[coda.final] ?? "";
  }
  return {
    start,
    end: coda.end,
    initial,
    vowel,
    final: { thai: coda.final, roman: finalRoman },
    silent: coda.silent,
    roman: initial.roman + vowel.roman + finalRoman,
    rules: [...rules, ...coda.rules],
    cost: COST.syllable + baseCost + coda.cost,
    openEnd: mode === "optional" && coda.final === "" && coda.silent === ""
  };
}

// src/dictionary/data/combining-forms.ts
var PREFIX_FORMS = {
  // name stems
  \u0E20\u0E31\u0E17\u0E23: "phat-tha-ra",
  \u0E28\u0E38\u0E20: "sup-pha",
  \u0E18\u0E19: "tha-na",
  \u0E18\u0E35\u0E23: "thi-ra",
  \u0E08\u0E34\u0E23: "chi-ra",
  \u0E28\u0E35\u0E25: "sin-la",
  \u0E1E\u0E0A\u0E23: "phat-cha-ra",
  \u0E1E\u0E31\u0E0A\u0E23: "phat-cha-ra",
  \u0E13\u0E31\u0E10: "nat-tha",
  \u0E13\u0E31\u0E29\u0E10: "nat-tha",
  \u0E01\u0E24\u0E29\u0E13: "krit-sa-na",
  \u0E01\u0E24\u0E15: "krit-ta",
  \u0E17\u0E31\u0E28\u0E19: "that-sa-na",
  \u0E1A\u0E38\u0E29\u0E22: "but-sa-ya",
  \u0E23\u0E31\u0E15\u0E19: "rat-ta-na",
  \u0E27\u0E31\u0E12\u0E19: "wat-tha-na",
  \u0E2D\u0E38\u0E1A\u0E25: "u-bon",
  \u0E1E\u0E34\u0E21\u0E25: "phi-mon",
  \u0E19\u0E34\u0E23: "ni-ra",
  \u0E27\u0E34\u0E28: "wit-sa",
  \u0E1E\u0E07\u0E28: "phong-sa",
  \u0E2D\u0E23\u0E34\u0E22: "a-ri-ya",
  \u0E01\u0E31\u0E19\u0E15: "kan-ta",
  \u0E19\u0E19\u0E17: "non-tha",
  \u0E1E\u0E35\u0E23: "phi-ra",
  \u0E27\u0E31\u0E0A\u0E23: "wat-cha-ra",
  \u0E27\u0E34\u0E21\u0E25: "wi-mon",
  \u0E2D\u0E31\u0E28\u0E27: "at-sa-wa",
  \u0E22\u0E38\u0E17\u0E18: "yut-tha",
  \u0E27\u0E23: "wo-ra",
  \u0E08\u0E35\u0E23: "chi-ra",
  \u0E1E\u0E34\u0E23: "phi-ra",
  \u0E20\u0E34\u0E23: "phi-ra",
  \u0E1E\u0E31\u0E12\u0E19: "phat-tha-na",
  \u0E27\u0E38\u0E12\u0E34: "wut-thi",
  \u0E2D\u0E23\u0E23\u0E16: "at-tha",
  \u0E20\u0E34\u0E23\u0E21\u0E22: "phi-rom-ya",
  // compound stems in ordinary vocabulary
  \u0E1E\u0E38\u0E17\u0E18: "phut-tha",
  \u0E01\u0E32\u0E0D\u0E08\u0E19: "kan-cha-na",
  \u0E23\u0E32\u0E0A: "rat-cha",
  \u0E40\u0E2D\u0E01: "ek-ka",
  \u0E18\u0E23\u0E23\u0E21: "tham-ma",
  \u0E01\u0E23\u0E23\u0E21: "kam-ma",
  \u0E23\u0E31\u0E10: "rat-tha",
  \u0E40\u0E28\u0E23\u0E29\u0E10: "set-tha",
  \u0E1B\u0E23\u0E30\u0E27\u0E31\u0E15\u0E34: "pra-wat-ti",
  \u0E2D\u0E38\u0E1A\u0E31\u0E15\u0E34: "u-bat-ti",
  \u0E28\u0E34\u0E25\u0E1B: "sin-la-pa"
};
var SUFFIX_FORMS = {
  \u0E01\u0E23: "kon",
  \u0E01\u0E23\u0E13\u0E4C: "kon",
  \u0E18\u0E23: "thon",
  \u0E20\u0E23\u0E13\u0E4C: "phon",
  \u0E1E\u0E23: "phon",
  \u0E27\u0E14\u0E35: "wa-di"
};
var STEM_FORMS = {
  \u0E20\u0E31\u0E17\u0E23\u0E32: "phat-tha-ra",
  \u0E1E\u0E31\u0E0A\u0E23\u0E32: "phat-cha-ra",
  \u0E23\u0E31\u0E15\u0E19\u0E32: "rat-ta-na",
  \u0E01\u0E24\u0E29\u0E13\u0E32: "krit-sa-na",
  \u0E17\u0E31\u0E28\u0E19\u0E32: "that-sa-na",
  \u0E27\u0E31\u0E12\u0E19\u0E32: "wat-tha-na",
  \u0E18\u0E19\u0E32: "tha-na"
};

// src/syllable/candidate.ts
function romanRun(start, end, thai, romans, cost, rule = "combining-form") {
  const make = (roman, k) => ({
    start,
    end,
    initial: { thai: "", roman: "" },
    vowel: { thai: "", roman: "", implicit: false },
    final: { thai: "", roman: "" },
    silent: "",
    roman,
    rules: [rule],
    cost: 0,
    openEnd: false,
    thai: k === 0 ? thai : ""
  });
  const [first, ...rest] = romans.map(make);
  return { ...first, cost, next: rest };
}

// src/syllable/combining-forms.ts
var prefixForms = new Dictionary(PREFIX_FORMS);
var suffixForms = new Dictionary(SUFFIX_FORMS);
var stemForms = new Dictionary(STEM_FORMS);
function combiningFormCandidates(w, i, out) {
  const forms = [
    [prefixForms, (end) => end < w.length && !isDependentMark(w[end])],
    [suffixForms, (end) => end === w.length && i > 0],
    [stemForms, (end) => end === w.length || !isDependentMark(w[end])]
  ];
  for (const [dict, fits] of forms) {
    for (const key of dict.matchesAt(w, i)) {
      const entry = dict.get(key);
      if (!entry || !fits(i + key.length)) continue;
      if (key.endsWith("\u0E23") && w[i + key.length] === "\u0E23") continue;
      const romans = entry.words.flat();
      out.push(romanRun(i, i + key.length, key, romans, COST.combiningForm + romans.length * COST.syllable));
    }
  }
}

// src/syllable/initials.ts
var SPLITS_FALSE_CLUSTER = /^[ิุู]/;
var LEADING_O_REST = /^(?:่า|ู่|าก)/;
function initialsAt(w, j) {
  const c = w[j];
  if (!isConsonant(c) || c === void 0) return [];
  const out = [{ thai: c, roman: INITIAL[c] ?? "", end: j + 1, cost: 0 }];
  const d = w[j + 1];
  if (!isConsonant(d) || d === void 0) return out;
  const pair = c + d;
  if (TRUE_CLUSTERS.has(pair)) {
    out.push({ thai: pair, roman: (INITIAL[c] ?? "") + (INITIAL[d] ?? ""), end: j + 2, cost: LOAN_CLUSTERS.has(pair) ? COST.loanCluster : 0, rule: "true-cluster" });
  } else if (FALSE_CLUSTERS.has(pair) && // จร is a false cluster only in จริง (เจริญ is cha-roen). After a pre-vowel the ิ belongs to เ-ิ (เสริม soem).
  (pair === "\u0E08\u0E23" ? w.startsWith("\u0E08\u0E23\u0E34\u0E07", j) : !SPLITS_FALSE_CLUSTER.test(w.slice(j + 2)) || isPreVowel(w[j - 1]))) {
    out.push({ thai: pair, roman: INITIAL[c] ?? "", end: j + 2, cost: COST.falseCluster, rule: "false-cluster" });
  } else if (pair === "\u0E17\u0E23") {
    out.push({ thai: pair, roman: "s", end: j + 2, cost: COST.thorRorS, rule: "thor-ror" });
    out.push({ thai: pair, roman: "thr", end: j + 2, cost: COST.thorRorThr, rule: "true-cluster" });
  } else if (c === "\u0E2B" && LEADING_H_TARGETS.has(d)) {
    out.push({ thai: pair, roman: INITIAL[d] ?? "", end: j + 2, cost: 0, rule: "leading-h" });
  } else if (pair === "\u0E2D\u0E22" && LEADING_O_REST.test(w.slice(j + 2))) {
    out.push({ thai: pair, roman: "y", end: j + 2, cost: 0, rule: "leading-o" });
  }
  return out;
}

// src/syllable/leading-consonant.ts
var SONORANTS = /* @__PURE__ */ new Set(["\u0E07", "\u0E0D", "\u0E19", "\u0E21", "\u0E22", "\u0E23", "\u0E25", "\u0E27"]);
var LEADERS = /* @__PURE__ */ new Set([..."\u0E02\u0E03\u0E09\u0E10\u0E16\u0E1C\u0E1D\u0E28\u0E29\u0E2A\u0E2B\u0E01\u0E08\u0E0E\u0E0F\u0E14\u0E15\u0E1A\u0E1B\u0E2D"]);
function strandsPreVowel(w, e) {
  if (!isConsonant(w[e])) return false;
  let k = e + 1;
  if (isToneMark(w[k])) k++;
  const a = w[k];
  const b = w[k + 1];
  if (a === "\u0E34") return isConsonant(b) && !isDependentMark(w[k + 2]);
  if (a === "\u0E35") return b === "\u0E22" && w[k + 2] !== KARAN;
  return a === "\u0E2D" || a === "\u0E37" && b === "\u0E2D";
}
function leadingConsonantCandidates(w, i, pre, out, readRest) {
  const c1 = w[i + 1];
  if (!pre || c1 === void 0 || !LEADERS.has(c1) || !isConsonant(w[i + 2])) return;
  const lead = {
    start: i + 1,
    end: i + 2,
    initial: { thai: c1, roman: INITIAL[c1] ?? "" },
    vowel: { thai: "", roman: "a", implicit: true },
    final: { thai: "", roman: "" },
    silent: "",
    roman: `${INITIAL[c1] ?? ""}a`,
    rules: ["leading-consonant", "implicit-a"],
    cost: 0,
    openEnd: false
  };
  const extra = SONORANTS.has(w[i + 2]) ? COST.leadingConsonantSonorant : COST.leadingConsonant;
  for (const second of readRest(pre + w.slice(i + 2))) {
    const end = i + 1 + second.end;
    out.push({
      ...lead,
      cost: COST.syllable + COST.implicitA + extra + second.cost,
      next: [{ ...second, start: i + 2, end, thai: pre + w.slice(i + 2, end) }]
    });
  }
}

// src/syllable/ru-lu.ts
function ruLuCandidates(w, i, out) {
  const none = (end) => ({ final: "", silent: "", end, cost: 0, rules: [] });
  const push = (c2) => {
    if (c2) out.push(c2);
  };
  const silentInitial = { thai: "", roman: "" };
  const c = w[i];
  if (c === "\u0E26") {
    const end = w[i + 1] === "\u0E45" || w[i + 1] === "\u0E32" ? i + 2 : i + 1;
    push(assemble(i, silentInitial, { thai: w.slice(i, end), roman: "lue", implicit: false }, none(end), "none", COST.ruLu, ["ru-lu"]));
    return;
  }
  if (c === "\u0E24") {
    if (w[i + 1] === "\u0E45" || w[i + 1] === "\u0E32") {
      push(assemble(i, silentInitial, { thai: w.slice(i, i + 2), roman: "rue", implicit: false }, none(i + 2), "none", COST.ruLu, ["ru-lu"]));
      return;
    }
    for (const coda of codasAt(w, i + 1, "none")) {
      push(assemble(i, silentInitial, { thai: "\u0E24", roman: "rue", implicit: false }, coda, "none", COST.ruLu, ["ru-lu"]));
    }
    for (const coda of codasAt(w, i + 1, "required")) {
      push(assemble(i, silentInitial, { thai: "\u0E24", roman: "ri", implicit: false }, coda, "required", COST.ruLu + 3, ["ru-lu"]));
    }
    return;
  }
  if (c !== void 0 && isConsonant(c) && w[i + 1] === "\u0E24") {
    const roman = RU_AS_ARUE_AFTER.has(c) ? "arue" : RU_AS_RUE_AFTER.has(c) ? "rue" : "ri";
    for (const coda of codasAt(w, i + 2, "optional")) {
      push(assemble(i, { thai: c, roman: INITIAL[c] ?? "" }, { thai: "-\u0E24", roman, implicit: false }, coda, "optional", COST.ruLu, ["ru-lu"]));
    }
  }
}

// src/syllable/templates.ts
function v(thai, roman, end, final, cost = 0, rule) {
  return rule ? { thai, roman, end, final, cost, implicit: false, rule } : { thai, roman, end, final, cost, implicit: false };
}
function nucleiAt(w, k, pre) {
  let p = k;
  const ab = isAboveBelowVowel(w[p]) ? w[p] : "";
  if (ab) p++;
  if (isToneMark(w[p])) p++;
  const x = w[p];
  const y = w[p + 1];
  switch (pre) {
    case "":
      switch (ab) {
        case "": {
          if (x === "\u0E30") return [v("-\u0E30", "a", p + 1, "none")];
          if (x === "\u0E32") return [v("-\u0E32", "a", p + 1, "optional")];
          if (x === "\u0E33") return [v("-\u0E33", "am", p + 1, "none")];
          const out = [];
          if (x === "\u0E2D") out.push(v("-\u0E2D", "o", p + 1, "optional"));
          if (x === "\u0E27") out.push(v("-\u0E27-", "ua", p + 1, "required", COST.woVowel, "wo-vowel"));
          if (x === "\u0E23" && y === "\u0E23") {
            out.push(v("-\u0E23\u0E23-", "a", p + 2, "required", 0, "ror-han"));
            out.push(v("-\u0E23\u0E23", "an", p + 2, "none", 0, "ror-han"));
          }
          out.push({ thai: "", roman: "o", end: p, final: "required", cost: COST.implicitO, implicit: true, rule: "implicit-o" });
          out.push({ thai: "", roman: "a", end: p, final: "none", cost: COST.implicitA, implicit: true, rule: "implicit-a" });
          return out;
        }
        case "\u0E31":
          if (x === "\u0E27") return y === "\u0E30" ? [v("-\u0E31\u0E27\u0E30", "ua", p + 2, "none")] : [v("-\u0E31\u0E27", "ua", p + 1, "optional")];
          return [v("-\u0E31", "a", p, "required")];
        case "\u0E34":
          return [v("-\u0E34", "i", p, "optional")];
        case "\u0E35":
          return [v("-\u0E35", "i", p, "optional")];
        case "\u0E36":
          return [v("-\u0E36", "ue", p, "optional")];
        case "\u0E37":
          return x === "\u0E2D" ? [v("-\u0E37\u0E2D", "ue", p + 1, "optional"), v("-\u0E37", "ue", p, "required")] : [v("-\u0E37", "ue", p, "required")];
        case "\u0E38":
          return [v("-\u0E38", "u", p, "optional")];
        case "\u0E39":
          return [v("-\u0E39", "u", p, "optional")];
        case "\u0E47":
          return x === "\u0E2D" ? [v("-\u0E47\u0E2D", "o", p + 1, "optional")] : [v("-\u0E47", "o", p, "none", COST.maiTaikhuO)];
      }
      return [];
    case "\u0E40":
      switch (ab) {
        case "":
          if (x === "\u0E30") return [v("\u0E40-\u0E30", "e", p + 1, "none")];
          if (x === "\u0E32") return y === "\u0E30" ? [v("\u0E40-\u0E32\u0E30", "o", p + 2, "none")] : [v("\u0E40-\u0E32", "ao", p + 1, "none")];
          if (x === "\u0E2D") return y === "\u0E30" ? [v("\u0E40-\u0E2D\u0E30", "oe", p + 2, "none")] : [v("\u0E40-\u0E2D", "oe", p + 1, "optional")];
          return [v("\u0E40-", "e", p, "optional")];
        case "\u0E35":
          if (x !== "\u0E22") return [];
          return y === "\u0E30" ? [v("\u0E40-\u0E35\u0E22\u0E30", "ia", p + 2, "none")] : [v("\u0E40-\u0E35\u0E22", "ia", p + 1, "optional")];
        case "\u0E37":
          if (x !== "\u0E2D") return [];
          return y === "\u0E30" ? [v("\u0E40-\u0E37\u0E2D\u0E30", "uea", p + 2, "none")] : [v("\u0E40-\u0E37\u0E2D", "uea", p + 1, "optional")];
        case "\u0E34":
          return [v("\u0E40-\u0E34", "oe", p, "required")];
        case "\u0E47":
          return [v("\u0E40-\u0E47", "e", p, "required")];
      }
      return [];
    case "\u0E41":
      if (ab === "") return x === "\u0E30" ? [v("\u0E41-\u0E30", "ae", p + 1, "none")] : [v("\u0E41-", "ae", p, "optional")];
      if (ab === "\u0E47") return [v("\u0E41-\u0E47", "ae", p, "required")];
      return [];
    case "\u0E42":
      if (ab === "") return x === "\u0E30" ? [v("\u0E42-\u0E30", "o", p + 1, "none")] : [v("\u0E42-", "o", p, "optional")];
      return [];
    case "\u0E43":
      return ab === "" ? [v("\u0E43-", "ai", p, "none")] : [];
    case "\u0E44":
      if (ab !== "") return [];
      return x === "\u0E22" ? [v("\u0E44-", "ai", p, "none"), v("\u0E44-\u0E22", "ai", p + 1, "none", COST.silentYo, "silent-yo")] : [v("\u0E44-", "ai", p, "none")];
  }
  return [];
}

// src/syllable/candidates.ts
function candidatesAt(w, i, compounds = true, wordStart = i === 0) {
  const out = [];
  const pre = isPreVowel(w[i]) ? w[i] : "";
  const j = pre ? i + 1 : i;
  if (!pre) ruLuCandidates(w, i, out);
  if (compounds) {
    combiningFormCandidates(w, i, out);
    leadingConsonantCandidates(w, i, pre, out, (s) => candidatesAt(s, 0, false));
  }
  if (i === 0 && w.startsWith("\u0E1A\u0E23\u0E34")) {
    out.push({
      start: 0,
      end: 1,
      initial: { thai: "\u0E1A", roman: "b" },
      vowel: { thai: "", roman: "o", implicit: true },
      final: { thai: "", roman: "" },
      silent: "",
      roman: "bo",
      rules: ["implicit-o"],
      cost: COST.syllable,
      openEnd: false
    });
  }
  for (const init of initialsAt(w, j)) {
    for (const nucleus of nucleiAt(w, init.end, pre)) {
      const vowel = { thai: nucleus.thai, roman: nucleus.roman, implicit: nucleus.implicit };
      const base = init.cost + nucleus.cost;
      const rules = [];
      if (init.rule) rules.push(init.rule);
      if (nucleus.rule) rules.push(nucleus.rule);
      for (const coda of codasAt(w, nucleus.end, nucleus.final, !nucleus.implicit)) {
        const stranded = nucleus.thai === "\u0E40-" && coda.final === "" && coda.silent === "" && LEADERS.has(init.thai) && strandsPreVowel(w, coda.end);
        if (stranded) continue;
        let extra = 0;
        if (nucleus.rule === "implicit-a") {
          if (coda.end >= w.length) extra += COST.implicitAWordEnd;
          if (!wordStart) extra += COST.implicitAMidWord;
          if (init.rule === "true-cluster") extra += COST.implicitAAfterCluster;
        }
        const cand = assemble(i, { thai: init.thai, roman: init.roman }, vowel, coda, nucleus.final, base + extra, rules);
        if (cand) out.push(cand);
      }
    }
  }
  return out;
}

// src/syllable/parse.ts
var LONE_SOUND = {
  "\u0E30": "a",
  "\u0E31": "a",
  "\u0E32": "a",
  "\u0E33": "am",
  "\u0E34": "i",
  "\u0E35": "i",
  "\u0E36": "ue",
  "\u0E37": "ue",
  "\u0E38": "u",
  "\u0E39": "u",
  "\u0E40": "e",
  "\u0E41": "ae",
  "\u0E42": "o",
  "\u0E43": "ai",
  "\u0E44": "ai",
  "\u0E24": "rue",
  "\u0E26": "lue"
};
function fallback(w, i) {
  const ch = w[i];
  const roman = LONE_SOUND[ch] ?? INITIAL[ch] ?? "";
  return {
    start: i,
    end: i + 1,
    initial: { thai: "", roman: "" },
    vowel: { thai: "", roman: "", implicit: false },
    final: { thai: "", roman: "" },
    silent: roman ? "" : ch,
    roman,
    rules: ["fallback"],
    cost: COST.fallback,
    openEnd: false
  };
}
var MIN_IN_WORD_LENGTH = 3;
function lexiconCandidates(w, i, lexicon) {
  const out = [];
  for (const key of lexicon.matchesAt(w, i)) {
    const end = i + key.length;
    const entry = lexicon.get(key);
    if (!entry || key.length < MIN_IN_WORD_LENGTH || entry.words.length !== 1) continue;
    if (end < w.length && isDependentMark(w[end])) continue;
    const romans = entry.words[0];
    out.push(romanRun(i, end, key, romans, romans.length * COST.syllable + COST.inWordDictionary, "dictionary"));
  }
  return out;
}
function couldBeFinal(ch) {
  return ch !== void 0 && isConsonant(ch) && !NOT_FINAL.has(ch) && FINAL[ch] !== void 0;
}
function parseWithCost(word, lexicon) {
  const n = word.length;
  const CLOSED = 0;
  const OPEN = 1;
  const BOUNDARY = 2;
  const STATES = 3;
  const best = new Array((n + 1) * STATES).fill(Infinity);
  const via = new Array((n + 1) * STATES);
  best[0] = 0;
  const stepsAt = (i, wordStart) => [
    ...candidatesAt(word, i, true, wordStart),
    ...lexicon ? lexiconCandidates(word, i, lexicon) : [],
    fallback(word, i)
  ];
  for (let i = 0; i < n; i++) {
    let midWord;
    for (let state = 0; state < STATES; state++) {
      const from = i * STATES + state;
      const here = best[from];
      if (here === Infinity) continue;
      const cands = state === BOUNDARY || i === 0 ? stepsAt(i, true) : midWord ?? (midWord = stepsAt(i, false));
      for (const c of cands) {
        let total = here + c.cost;
        const cluster = c.rules.includes("true-cluster");
        if (state === OPEN && c.vowel.implicit && !cluster && couldBeFinal(word[i])) total += COST.implicitAfterOpen;
        const last = c.next?.length ? c.next[c.next.length - 1] : c;
        const morpheme = last.rules.includes("combining-form") || last.rules.includes("dictionary");
        const next = morpheme ? BOUNDARY : last.openEnd ? OPEN : CLOSED;
        const to = last.end * STATES + next;
        if (total < best[to]) {
          best[to] = total;
          via[to] = { cand: c, from };
        }
      }
    }
  }
  let at = n * STATES;
  for (let state = 1; state < STATES; state++) {
    if (best[n * STATES + state] < best[at]) at = n * STATES + state;
  }
  const cost = best[at];
  const out = [];
  while (at >= STATES) {
    const step = via[at];
    out.push(...[step.cand, ...step.cand.next ?? []].reverse());
    at = step.from;
  }
  return { syllables: out.reverse(), cost };
}
function parseSyllables(word, lexicon) {
  return parseWithCost(word, lexicon).syllables;
}
function toSyllableResult(word, c) {
  return {
    thai: c.thai ?? word.slice(c.start, c.end),
    roman: c.roman,
    initial: c.initial,
    vowel: c.vowel,
    final: c.final,
    silent: c.silent,
    rules: c.rules
  };
}
function syllabify(word, lexicon) {
  return parseSyllables(word, lexicon).map((c) => toSyllableResult(word, c));
}

// src/names.ts
var NAME_TITLES = ["\u0E19\u0E32\u0E07\u0E2A\u0E32\u0E27", "\u0E40\u0E14\u0E47\u0E01\u0E0A\u0E32\u0E22", "\u0E40\u0E14\u0E47\u0E01\u0E2B\u0E0D\u0E34\u0E07", "\u0E19\u0E32\u0E22", "\u0E19\u0E32\u0E07"];
var SHORT_TITLES = /* @__PURE__ */ new Set(["\u0E19\u0E32\u0E22", "\u0E19\u0E32\u0E07"]);
var TITLE_WORDS = [
  "\u0E19\u0E32\u0E07\u0E1E\u0E22\u0E32\u0E1A\u0E32\u0E25",
  "\u0E19\u0E32\u0E07\u0E41\u0E1A\u0E1A",
  "\u0E19\u0E32\u0E07\u0E07\u0E32\u0E21",
  "\u0E19\u0E32\u0E07\u0E40\u0E2D\u0E01",
  "\u0E19\u0E32\u0E07\u0E23\u0E49\u0E32\u0E22",
  "\u0E19\u0E32\u0E07\u0E23\u0E33",
  "\u0E19\u0E32\u0E07\u0E2A\u0E19\u0E21",
  "\u0E19\u0E32\u0E07\u0E01\u0E33\u0E19\u0E31\u0E25",
  "\u0E19\u0E32\u0E07\u0E2A\u0E32\u0E27\u0E43\u0E0A\u0E49",
  "\u0E19\u0E32\u0E22\u0E41\u0E1E\u0E17\u0E22\u0E4C",
  "\u0E19\u0E32\u0E22\u0E17\u0E2B\u0E32\u0E23",
  "\u0E19\u0E32\u0E22\u0E15\u0E33\u0E23\u0E27\u0E08",
  "\u0E19\u0E32\u0E22\u0E2D\u0E33\u0E40\u0E20\u0E2D",
  "\u0E19\u0E32\u0E22\u0E01\u0E40\u0E17\u0E28\u0E21\u0E19\u0E15\u0E23\u0E35",
  "\u0E19\u0E32\u0E22\u0E2B\u0E19\u0E49\u0E32",
  "\u0E19\u0E32\u0E22\u0E17\u0E38\u0E19",
  "\u0E19\u0E32\u0E22\u0E1E\u0E23\u0E32\u0E19",
  "\u0E19\u0E32\u0E22\u0E17\u0E49\u0E32\u0E22",
  "\u0E19\u0E32\u0E22\u0E1B\u0E23\u0E30\u0E01\u0E31\u0E19"
];
var ABBREVIATED_TITLES = /* @__PURE__ */ new Set(["\u0E19.\u0E2A.", "\u0E14.\u0E0A.", "\u0E14.\u0E0D.", "\u0E14\u0E23.", "\u0E28.", "\u0E23\u0E28.", "\u0E1C\u0E28.", "\u0E19\u0E1E.", "\u0E1E\u0E0D."]);
function endsWordAt(words, length) {
  let at = 0;
  for (const w of words) {
    at += w.length;
    if (at >= length) return at === length;
  }
  return false;
}
var NameTracker = class {
  constructor() {
    /** A title was just seen: the next Thai run is a given name. */
    __publicField(this, "givenNext", false);
    /** A given name was just read: a Thai run after a single space is the surname. */
    __publicField(this, "surnameNext", false);
    __publicField(this, "singleSpaceBefore", false);
    /** Thai letters and punctuation since the last space, to recognise abbreviated titles (น.ส.). */
    __publicField(this, "recent", "");
  }
  /**
   * Split a Thai run into words when it holds a name; `undefined` when ordinary segmentation applies.
   * `segment` is the word segmenter: a title only counts when it ends on a word boundary, which tells the
   * title นาย in นายสมชาย from the word นายก in นายกรัฐมนตรี.
   */
  thai(text, segment) {
    const singleSpace = this.singleSpaceBefore;
    this.singleSpaceBefore = false;
    this.recent += text;
    if (this.givenNext) {
      this.givenNext = false;
      this.surnameNext = true;
      return [{ text, name: true }];
    }
    if (this.surnameNext) {
      this.surnameNext = false;
      if (singleSpace) return [{ text, name: true }];
    }
    const title = NAME_TITLES.find((t) => text.startsWith(t));
    if (!title) return void 0;
    if (text === title) {
      this.givenNext = true;
      return void 0;
    }
    if (TITLE_WORDS.some((w) => text.startsWith(w))) return void 0;
    if (SHORT_TITLES.has(title) && !endsWordAt(segment(text), title.length)) return void 0;
    this.surnameNext = true;
    return [
      { text: title, name: false },
      { text: text.slice(title.length), name: true }
    ];
  }
  space(text) {
    this.recent = "";
    this.singleSpaceBefore = text === " ";
    if (text.includes("\n")) this.reset();
  }
  punct(text) {
    this.singleSpaceBefore = false;
    this.recent += text;
    if (ABBREVIATED_TITLES.has(this.recent)) {
      this.givenNext = true;
      this.surnameNext = false;
    } else if (text !== ".") {
      this.reset();
    }
  }
  /** Any other token ends a name. */
  other() {
    this.reset();
  }
  reset() {
    this.givenNext = false;
    this.surnameNext = false;
    this.singleSpaceBefore = false;
    this.recent = "";
  }
};

// src/text/tokenize.ts
var ETC = "\u0E2F\u0E25\u0E2F";
function isDigit(ch) {
  return ch !== void 0 && (ch >= "0" && ch <= "9" || isThaiDigit(ch));
}
function isSpace(ch) {
  return /\s/.test(ch);
}
function isLatinLetter(ch) {
  return /\p{L}|\p{M}/u.test(ch) && !isThaiLetter(ch);
}
function tokenize(text) {
  const tokens = [];
  const chars = [...text];
  let offset = 0;
  let i = 0;
  const push = (type, len) => {
    let s = "";
    for (let k = 0; k < len; k++) s += chars[i + k];
    const last = tokens[tokens.length - 1];
    const mergeable = type === "thai" || type === "latin" || type === "number" || type === "space" || type === "punct";
    if (last && last.type === type && mergeable && last.end === offset) {
      last.text += s;
      last.end += s.length;
    } else {
      tokens.push({ type, text: s, start: offset, end: offset + s.length });
    }
    offset += s.length;
    i += len;
  };
  while (i < chars.length) {
    const ch = chars[i];
    if (ch === PAIYANNOI && chars.slice(i, i + 3).join("") === ETC) push("etc", 3);
    else if (ch === PAIYANNOI) push("paiyannoi", 1);
    else if (ch === MAI_YAMOK) push("mai-yamok", 1);
    else if (isThaiLetter(ch)) push("thai", 1);
    else if (isDigit(ch)) push("number", 1);
    else if ((ch === "." || ch === ",") && isDigit(chars[i - 1]) && isDigit(chars[i + 1]) && tokens[tokens.length - 1]?.type === "number") push("number", 1);
    else if (isSpace(ch)) push("space", 1);
    else if (isLatinLetter(ch)) push("latin", 1);
    else push("punct", 1);
  }
  return tokens;
}

// src/romanizer.ts
var CACHE_LIMIT = 2e4;
var NAME_TITLE = /(^|\s)(นางสาว|เด็กชาย|เด็กหญิง|นาย|นาง)(?=[ก-ฮเ-ไ])/gu;
var SENTENCE_END = /[.!?…]\s*$/;
function confidenceOf(syllables) {
  if (syllables.some((s) => s.rules.includes("fallback"))) return "low";
  if (syllables.some((s) => s.vowel.implicit)) return "medium";
  return "high";
}
function dictionarySyllables(entry) {
  const all = entry.words.flat();
  return all.map((roman) => ({
    thai: all.length === 1 ? entry.thai : "",
    roman,
    initial: { thai: "", roman: "" },
    vowel: { thai: "", roman: "", implicit: false },
    final: { thai: "", roman: "" },
    silent: "",
    rules: []
  }));
}
var Romanizer = class {
  constructor(config = {}) {
    /** Words added with `addWord`/`addWords` or the `dictionary` constructor option. Searched before the built-in dictionary. */
    __publicField(this, "userDictionary");
    __publicField(this, "defaults");
    __publicField(this, "cache", /* @__PURE__ */ new Map());
    const { dictionary, ...rest } = config;
    resolveOptions(rest);
    this.defaults = rest;
    this.userDictionary = new Dictionary(dictionary);
  }
  /** Romanize text. Thai is converted; other text is kept unless `keepNonThai: false`. */
  romanize(text, options) {
    return this.analyze(text, options).output;
  }
  /**
   * Romanize a personal name: each space-separated part is one word, title-cased by default.
   * A title written against the name (นางสาววิชุดา) is split off first.
   */
  romanizeName(name, options) {
    const spaced = normalizeThai(name).replace(NAME_TITLE, "$1$2 ");
    return this.romanize(spaced, { case: "title", ...options, segmenter: "none" });
  }
  /** Romanize text and return every token, word and syllable with how it was read. */
  analyze(text, options) {
    if (typeof text !== "string") throw new TypeError("text must be a string");
    const opts = resolveOptions(this.defaults, options);
    const stack = this.stack(opts);
    const normalized = normalizeThai(text);
    const warnings = [];
    const tokens = [];
    let lastWord = "";
    let capNext = opts.case === "sentence";
    const cased = (roman) => {
      if (!roman) return roman;
      if (opts.case !== "sentence") return applyCase(roman, opts.case, opts.wordSeparator);
      const lower = roman.toLowerCase();
      if (!capNext) return lower;
      capNext = false;
      return capitalize(lower);
    };
    const lexicon = opts.useBuiltinDictionary ? getBuiltinDictionary() : void 0;
    const costs = /* @__PURE__ */ new Map();
    const wordCost = (w) => {
      let c = costs.get(w);
      if (c === void 0) {
        const entry = stack.get(w);
        c = entry ? entry.words.flat().length * COST.syllable + COST.inWordDictionary : parseWithCost(w, lexicon).cost;
        costs.set(w, c);
      }
      return c;
    };
    const segment = (run) => segmentThai(run, opts.segmenter, stack, wordCost);
    const names = opts.detectNames ? new NameTracker() : void 0;
    for (const raw of tokenize(normalized)) {
      let output = "";
      let words;
      if (names) {
        if (raw.type === "space") names.space(raw.text);
        else if (raw.type === "punct") names.punct(raw.text);
        else if (raw.type !== "thai") names.other();
      }
      switch (raw.type) {
        case "thai": {
          const parts = names?.thai(raw.text, segment) ?? segment(raw.text).map((text2) => ({ text: text2, name: false }));
          words = parts.map(({ text: text2, name }) => {
            const word = this.word(text2, stack, opts, warnings);
            if (!name) return { ...word, roman: cased(word.roman) };
            const roman = opts.case === "sentence" ? capitalize(cased(word.roman)) : cased(word.roman);
            return { ...word, roman, name: true };
          });
          output = words.map((w) => w.roman).filter(Boolean).join(opts.wordSeparator);
          lastWord = words.length ? words[words.length - 1].roman : lastWord;
          break;
        }
        case "mai-yamok":
          output = opts.maiYamok === "repeat" ? opts.case === "sentence" ? cased(lastWord) : lastWord : opts.maiYamok === "keep" ? raw.text : "";
          break;
        case "paiyannoi":
          output = opts.paiyannoi === "keep" ? raw.text : "";
          break;
        case "etc":
          output = opts.paiyannoi === "keep" ? raw.text : opts.keepNonThai ? "etc." : "";
          if (SENTENCE_END.test(output)) capNext = opts.case === "sentence";
          break;
        case "number":
          output = opts.keepNonThai ? opts.thaiDigits === "arabic" ? thaiDigitToArabic(raw.text) : raw.text : "";
          if (output) capNext = false;
          break;
        case "latin":
          output = opts.keepNonThai ? raw.text : "";
          if (output) capNext = false;
          break;
        case "punct":
          output = opts.keepNonThai ? raw.text : "";
          if (opts.case === "sentence" && SENTENCE_END.test(raw.text)) capNext = true;
          break;
        case "space":
          output = raw.text;
          if (opts.case === "sentence" && raw.text.includes("\n")) capNext = true;
          break;
      }
      tokens.push(words ? { ...raw, output, words } : { ...raw, output });
    }
    return { input: text, normalized, output: this.join(tokens, opts), tokens, warnings };
  }
  /** Syllables of one word read by rule (dictionary not consulted). */
  syllabify(word) {
    return syllabify(normalizeThai(word));
  }
  addWord(thai, roman) {
    this.userDictionary.set(thai, roman);
    return this;
  }
  addWords(entries) {
    this.userDictionary.add(entries);
    return this;
  }
  /** Remove a user word, or hide a built-in one. Returns true if the word was known before. */
  removeWord(thai) {
    const known = this.lookup(thai) !== void 0;
    this.userDictionary.delete(thai, true);
    return known;
  }
  /** The RTGS a dictionary (user, then built-in) gives for a word, if any. */
  lookup(thai, options) {
    return this.stack(resolveOptions(this.defaults, options)).get(normalizeThai(thai))?.roman;
  }
  stack(opts) {
    const layers = [];
    if (opts.dictionary && Object.keys(opts.dictionary).length) layers.push(new Dictionary(opts.dictionary));
    layers.push(this.userDictionary);
    if (opts.useBuiltinDictionary) layers.push(getBuiltinDictionary());
    return new DictionaryStack(layers);
  }
  format(parts, opts) {
    return parts.map((syllables) => joinSyllables(syllables, opts.syllableSeparator, opts.hyphenateAmbiguous)).filter(Boolean).join(opts.wordSeparator);
  }
  word(thai, stack, opts, warnings) {
    const entry = stack.get(thai);
    if (entry) {
      return { thai, roman: this.format(entry.words, opts), source: "dictionary", confidence: "dictionary", syllables: dictionarySyllables(entry) };
    }
    const lexicon = opts.useBuiltinDictionary ? getBuiltinDictionary() : void 0;
    const key = lexicon ? thai : `\0${thai}`;
    let rule = this.cache.get(key);
    if (!rule) {
      const syllables = syllabify(thai, lexicon);
      rule = {
        syllables,
        confidence: confidenceOf(syllables),
        unparsed: syllables.filter((s) => s.rules.includes("fallback")).map((s) => s.thai)
      };
      if (this.cache.size >= CACHE_LIMIT) this.cache.clear();
      this.cache.set(key, rule);
    }
    for (const ch of rule.unparsed) {
      warnings.push({ code: "unparsed", word: thai, message: `"${ch}" in "${thai}" does not fit a Thai syllable and was read on its own` });
    }
    return {
      thai,
      roman: this.format([rule.syllables.map((s) => s.roman)], opts),
      source: "rules",
      confidence: rule.confidence,
      syllables: rule.syllables
    };
  }
  /** Concatenate token outputs, putting the word separator between a romanized word and a word-like neighbour. */
  join(tokens, opts) {
    let out = "";
    let prevWordish = false;
    let prevThai = false;
    for (const t of tokens) {
      if (!t.output) continue;
      const thai = t.type === "thai" || t.type === "mai-yamok";
      const wordish = thai || t.type === "latin" || t.type === "number";
      if (wordish && prevWordish && (thai || prevThai)) out += opts.wordSeparator;
      out += t.output;
      prevWordish = wordish;
      prevThai = thai;
    }
    return opts.keepNonThai ? out : out.replace(/\s+/g, " ").trim();
  }
};

// src/index.ts
var VERSION = "0.1.3";
var shared;
function defaultRomanizer() {
  shared ?? (shared = new Romanizer());
  return shared;
}
function createRomanizer(config) {
  return new Romanizer(config);
}
function romanize(text, options) {
  return defaultRomanizer().romanize(text, options);
}
function romanizeName(name, options) {
  return defaultRomanizer().romanizeName(name, options);
}
function analyze(text, options) {
  return defaultRomanizer().analyze(text, options);
}
function syllabify2(word) {
  return defaultRomanizer().syllabify(word);
}
export {
  BUILTIN_SOURCES,
  DEFAULT_OPTIONS,
  Dictionary,
  DictionaryStack,
  RTGS_TABLES,
  Romanizer,
  VERSION,
  analyze,
  createRomanizer,
  getBuiltinDictionary,
  hasIntlSegmenter,
  isThai,
  normalizeThai,
  parseRoman,
  resolveOptions,
  romanize,
  romanizeName,
  syllabify2 as syllabify
};
