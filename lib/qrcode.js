// Tiny self-contained QR encoder (byte mode, error correction level M, versions 1–10) → SVG path.
// No dependencies, no external image API: renders instantly offline / in the PWA.

// [ecCodewordsPerBlock, group1Blocks, group1DataCw, group2Blocks, group2DataCw] for level M
const EC_M = {
  1: [10, 1, 16, 0, 0],
  2: [16, 1, 28, 0, 0],
  3: [26, 1, 44, 0, 0],
  4: [18, 2, 32, 0, 0],
  5: [24, 2, 43, 0, 0],
  6: [16, 4, 27, 0, 0],
  7: [18, 4, 31, 0, 0],
  8: [22, 2, 38, 2, 39],
  9: [22, 3, 36, 2, 37],
  10: [26, 4, 43, 1, 44],
};

const ALIGN = {
  1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34],
  7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50],
};

// ---- GF(256) ----
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();
const gmul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

function rsGenerator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gmul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecLen) {
  const gen = rsGenerator(ecLen);
  const res = new Array(ecLen).fill(0);
  for (const b of data) {
    const factor = b ^ res.shift();
    res.push(0);
    for (let i = 0; i < ecLen; i++) res[i] ^= gmul(gen[i + 1], factor);
  }
  return res;
}

function dataCapacityBytes(v) {
  const [, g1, d1, g2, d2] = EC_M[v];
  const totalData = g1 * d1 + g2 * d2;
  const countBits = v < 10 ? 8 : 16;
  return Math.floor((totalData * 8 - 4 - countBits) / 8);
}

export function qrMatrix(text) {
  const bytes = Array.from(new TextEncoder().encode(String(text)));
  let version = 0;
  for (let v = 1; v <= 10; v++) {
    if (bytes.length <= dataCapacityBytes(v)) { version = v; break; }
  }
  if (!version) throw new Error('QR: text too long');
  const [ecLen, g1, d1, g2, d2] = EC_M[version];
  const totalData = g1 * d1 + g2 * d2;

  // Bit stream
  const bits = [];
  const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  push(0b0100, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  const capBits = totalData * 8;
  push(0, Math.min(4, capBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; data.length < totalData; pad ^= 0xec ^ 0x11) data.push(pad);

  // Blocks + EC
  const blocks = [];
  let off = 0;
  for (let i = 0; i < g1; i++) { const d = data.slice(off, off + d1); off += d1; blocks.push({ d, e: rsEncode(d, ecLen) }); }
  for (let i = 0; i < g2; i++) { const d = data.slice(off, off + d2); off += d2; blocks.push({ d, e: rsEncode(d, ecLen) }); }
  const cw = [];
  const maxD = Math.max(...blocks.map((b) => b.d.length));
  for (let i = 0; i < maxD; i++) for (const b of blocks) if (i < b.d.length) cw.push(b.d[i]);
  for (let i = 0; i < ecLen; i++) for (const b of blocks) cw.push(b.e[i]);

  // Matrix
  const size = version * 4 + 17;
  const m = Array.from({ length: size }, () => new Array(size).fill(null));
  const reserved = Array.from({ length: size }, () => new Array(size).fill(false));
  const setF = (r, c, v) => { m[r][c] = v; reserved[r][c] = true; };

  const finder = (r0, c0) => {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      const rr = r0 + r, cc = c0 + c;
      if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
      const inRing = r >= 0 && r <= 6 && c >= 0 && c <= 6;
      const dark = inRing && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
      setF(rr, cc, dark ? 1 : 0);
    }
  };
  finder(0, 0); finder(0, size - 7); finder(size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    if (!reserved[6][i]) setF(6, i, i % 2 === 0 ? 1 : 0);
    if (!reserved[i][6]) setF(i, 6, i % 2 === 0 ? 1 : 0);
  }

  const aligns = ALIGN[version];
  for (const r of aligns) for (const c of aligns) {
    if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) continue;
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
      const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
      setF(r + dr, c + dc, dark ? 1 : 0);
    }
  }

  setF(size - 8, 8, 1); // dark module

  // Reserve format info areas
  for (let i = 0; i < 9; i++) {
    if (!reserved[8][i]) { reserved[8][i] = true; }
    if (!reserved[i][8]) { reserved[i][8] = true; }
  }
  for (let i = 0; i < 8; i++) { reserved[8][size - 1 - i] = true; reserved[size - 1 - i][8] = true; }

  // Version info (v >= 7)
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const vbits = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const bit = (vbits >> i) & 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setF(b, a, bit);
      setF(a, b, bit);
    }
  }

  // Place data
  const dataBits = [];
  for (const b of cw) for (let i = 7; i >= 0; i--) dataBits.push((b >> i) & 1);
  let bi = 0;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let k = 0; k < size; k++) {
      const row = upward ? size - 1 - k : k;
      for (const c of [col, col - 1]) {
        if (reserved[row][c]) continue;
        m[row][c] = bi < dataBits.length ? dataBits[bi] : 0;
        bi++;
      }
    }
    upward = !upward;
  }

  const maskFn = [
    (r, c) => (r + c) % 2 === 0,
    (r) => r % 2 === 0,
    (r, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ];

  const applyMask = (grid, mask) => grid.map((row, r) => row.map((v, c) => (!reserved[r][c] && maskFn[mask](r, c) ? v ^ 1 : v)));

  const formatBits = (mask) => {
    const data5 = (0b00 << 3) | mask; // level M = 00
    let rem = data5;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    return ((data5 << 10) | rem) ^ 0x5412;
  };

  const drawFormat = (grid, mask) => {
    const f = formatBits(mask);
    for (let i = 0; i <= 5; i++) grid[i][8] = (f >> i) & 1;
    grid[7][8] = (f >> 6) & 1;
    grid[8][8] = (f >> 7) & 1;
    grid[8][7] = (f >> 8) & 1;
    for (let i = 9; i < 15; i++) grid[8][14 - i] = (f >> i) & 1;
    for (let i = 0; i < 8; i++) grid[8][size - 1 - i] = (f >> i) & 1;
    for (let i = 8; i < 15; i++) grid[size - 15 + i][8] = (f >> i) & 1;
    grid[size - 8][8] = 1;
  };

  const penalty = (g) => {
    let p = 0;
    const line = (arr) => {
      let run = 1;
      for (let i = 1; i < arr.length; i++) {
        if (arr[i] === arr[i - 1]) run++;
        else { if (run >= 5) p += run - 2; run = 1; }
      }
      if (run >= 5) p += run - 2;
      const s = arr.join('');
      for (const pat of ['10111010000', '00001011101']) {
        let idx = s.indexOf(pat);
        while (idx !== -1) { p += 40; idx = s.indexOf(pat, idx + 1); }
      }
    };
    for (let r = 0; r < size; r++) line(g[r]);
    for (let c = 0; c < size; c++) line(g.map((row) => row[c]));
    for (let r = 0; r < size - 1; r++) for (let c = 0; c < size - 1; c++) {
      const v = g[r][c];
      if (v === g[r][c + 1] && v === g[r + 1][c] && v === g[r + 1][c + 1]) p += 3;
    }
    let dark = 0;
    for (const row of g) for (const v of row) dark += v;
    const pct = (dark * 100) / (size * size);
    p += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return p;
  };

  let best = null, bestScore = Infinity, bestMask = 0;
  for (let mask = 0; mask < 8; mask++) {
    const g = applyMask(m, mask);
    drawFormat(g, mask);
    const sc = penalty(g);
    if (sc < bestScore) { bestScore = sc; best = g; bestMask = mask; }
  }
  return { size, modules: best, version, mask: bestMask };
}

export function qrSvgPath(text, quiet = 4) {
  const { size, modules } = qrMatrix(text);
  let d = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
    }
  }
  return { d, dim: size + quiet * 2, size };
}
