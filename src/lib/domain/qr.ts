// ── مولّد QR نقي (Byte mode · تصحيح خطأ M · إصدارات ١–١٠) ─────────────────
// No dependency: the counter only needs short ASCII payloads (invoice /
// piece tag), so a small spec-faithful encoder beats a heavy package.
// Reed–Solomon over GF(256)/0x11d, block interleaving, mask chosen by the
// standard penalty rules, format/version BCH. Rendered as inline SVG by
// components/print.tsx — thermal printers get crisp vector modules.

interface EcSpec {
  ecPerBlock: number;
  /** [blockCount, dataCodewordsPerBlock] groups, group 1 then group 2. */
  groups: [number, number][];
  alignment: number[];
  remainderBits: number;
}

// EC level M table, versions 1–10 (ISO/IEC 18004).
const EC_M: EcSpec[] = [
  { ecPerBlock: 10, groups: [[1, 16]], alignment: [], remainderBits: 0 },
  { ecPerBlock: 16, groups: [[1, 28]], alignment: [6, 18], remainderBits: 7 },
  { ecPerBlock: 26, groups: [[1, 44]], alignment: [6, 22], remainderBits: 7 },
  { ecPerBlock: 18, groups: [[2, 32]], alignment: [6, 26], remainderBits: 7 },
  { ecPerBlock: 24, groups: [[2, 43]], alignment: [6, 30], remainderBits: 7 },
  { ecPerBlock: 16, groups: [[4, 27]], alignment: [6, 34], remainderBits: 7 },
  { ecPerBlock: 18, groups: [[4, 31]], alignment: [6, 22, 38], remainderBits: 0 },
  { ecPerBlock: 22, groups: [[2, 38], [2, 39]], alignment: [6, 24, 42], remainderBits: 0 },
  { ecPerBlock: 22, groups: [[3, 36], [2, 37]], alignment: [6, 26, 46], remainderBits: 0 },
  { ecPerBlock: 26, groups: [[4, 43], [1, 44]], alignment: [6, 28, 50], remainderBits: 0 },
];

const dataCapacity = (spec: EcSpec) =>
  spec.groups.reduce((s, [count, per]) => s + count * per, 0);

// ── GF(256) ──────────────────────────────────────────────────────────────────
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}
const gfMul = (a: number, b: number) =>
  a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];

function rsGenerator(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= gfMul(poly[j], GF_EXP[i]); // × α^i
      next[j + 1] ^= poly[j]; // × x
    }
    poly = next;
  }
  return poly; // coefficients, constant term first
}

function rsRemainder(data: number[], ecLength: number): number[] {
  const gen = rsGenerator(ecLength);
  const result = new Array<number>(ecLength).fill(0);
  for (const byte of data) {
    const factor = byte ^ result.shift()!;
    result.push(0);
    for (let i = 0; i < ecLength; i++) result[i] ^= gfMul(gen[i], factor);
  }
  return result;
}

// ── Bitstream → interleaved codewords ────────────────────────────────────────
export interface QrCodewords {
  version: number;
  /** Data codewords before EC/interleaving (exported for round-trip tests). */
  data: number[];
  /** Final interleaved data+EC codewords placed in the matrix. */
  final: number[];
}

export function qrCodewords(text: string): QrCodewords {
  const bytes = [...new TextEncoder().encode(text)];
  let version = 0;
  let spec: EcSpec | undefined;
  for (let v = 1; v <= 10; v++) {
    const headerBits = 4 + (v <= 9 ? 8 : 16);
    if (headerBits + bytes.length * 8 <= dataCapacity(EC_M[v - 1]) * 8) {
      version = v;
      spec = EC_M[v - 1];
      break;
    }
  }
  if (!spec) throw new Error("نص الـQR أطول من سعة الإصدار العاشر");

  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4); // byte mode
  push(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  const capacityBits = dataCapacity(spec) * 8;
  push(0, Math.min(4, capacityBits - bits.length)); // terminator
  while (bits.length % 8 !== 0) bits.push(0);
  for (let pad = 0xec; bits.length < capacityBits; pad ^= 0xec ^ 0x11) push(pad, 8);

  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8)
    data.push(bits.slice(i, i + 8).reduce((acc, bit) => (acc << 1) | bit, 0));

  const blocks: { data: number[]; ec: number[] }[] = [];
  let offset = 0;
  for (const [count, per] of spec.groups)
    for (let i = 0; i < count; i++) {
      const blockData = data.slice(offset, offset + per);
      offset += per;
      blocks.push({ data: blockData, ec: rsRemainder(blockData, spec.ecPerBlock) });
    }

  const final: number[] = [];
  const maxData = Math.max(...blocks.map((b) => b.data.length));
  for (let i = 0; i < maxData; i++)
    for (const b of blocks) if (i < b.data.length) final.push(b.data[i]);
  for (let i = 0; i < spec.ecPerBlock; i++)
    for (const b of blocks) final.push(b.ec[i]);

  return { version, data, final };
}

// ── Matrix construction ──────────────────────────────────────────────────────
export interface QrMatrix {
  version: number;
  mask: number;
  size: number;
  /** modules[row][col], true = dark. No quiet zone — renderer adds it. */
  modules: boolean[][];
}

const MASK_FNS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function formatBits(mask: number): number {
  const data = (0b00 << 3) | mask; // EC level M indicator = 00
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return (((data << 10) | rem) ^ 0x5412) & 0x7fff;
}

function versionBits(version: number): number {
  let rem = version;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return ((version << 12) | rem) & 0x3ffff;
}

function buildMatrix(version: number, final: number[], mask: number): boolean[][] {
  const size = version * 4 + 17;
  const modules: (boolean | null)[][] = Array.from({ length: size }, () =>
    new Array<boolean | null>(size).fill(null),
  );
  const set = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) modules[r][c] = dark;
  };

  // Finder patterns + separators
  for (const [top, left] of [[0, 0], [0, size - 7], [size - 7, 0]] as const)
    for (let dr = -1; dr <= 7; dr++)
      for (let dc = -1; dc <= 7; dc++) {
        const inRing =
          dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        set(top + dr, left + dc, inRing);
      }

  // Timing
  for (let i = 8; i < size - 8; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }

  // Alignment patterns (skip the three finder corners)
  const centers = EC_M[version - 1].alignment;
  for (const r of centers)
    for (const c of centers) {
      if ((r === centers[0] && c === centers[0]) ||
          (r === centers[0] && c === centers[centers.length - 1]) ||
          (r === centers[centers.length - 1] && c === centers[0])) continue;
      for (let dr = -2; dr <= 2; dr++)
        for (let dc = -2; dc <= 2; dc++)
          set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }

  // Reserve format information areas + dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      set(8, i, false);
      set(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    set(8, size - 1 - i, false);
    set(size - 1 - i, 8, false);
  }
  set(size - 8, 8, true); // dark module (4·version + 9, 8)

  // Version information (version ≥ 7)
  if (version >= 7) {
    const bits = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1;
      set(Math.floor(i / 3), size - 11 + (i % 3), dark);
      set(size - 11 + (i % 3), Math.floor(i / 3), dark);
    }
  }

  // Data placement: zigzag in 2-column bands from bottom-right, skipping col 6
  const dataBits: number[] = [];
  for (const byte of final) for (let i = 7; i >= 0; i--) dataBits.push((byte >>> i) & 1);
  for (let i = 0; i < EC_M[version - 1].remainderBits; i++) dataBits.push(0);

  let bitIndex = 0;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col = 5;
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (const c of [col, col - 1]) {
        if (modules[row][c] === null) {
          let dark = bitIndex < dataBits.length && dataBits[bitIndex] === 1;
          bitIndex++;
          if (MASK_FNS[mask](row, c)) dark = !dark;
          modules[row][c] = dark;
        }
      }
    }
    upward = !upward;
  }

  // Format information
  const fmt = formatBits(mask);
  const bit = (i: number) => ((fmt >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6));
  set(8, 8, bit(7));
  set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
  set(size - 8, 8, true);

  return modules.map((row) => row.map((cell) => cell === true));
}

// ── Mask penalty (ISO rules N1–N4) ───────────────────────────────────────────
function penalty(modules: boolean[][]): number {
  const size = modules.length;
  let score = 0;
  const lines: boolean[][] = [...modules];
  for (let c = 0; c < size; c++) lines.push(modules.map((row) => row[c]));

  for (const line of lines) {
    // Rule 1: runs of ≥5 same-colour modules
    let runColor = line[0];
    let runLength = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && line[i] === runColor) runLength++;
      else {
        if (runLength >= 5) score += 3 + (runLength - 5);
        runColor = line[i];
        runLength = 1;
      }
    }
    // Rule 3: finder-like pattern with 4-module light guard
    const s = line.map((d) => (d ? "1" : "0")).join("");
    for (let i = 0; i + 11 <= size; i++) {
      const w = s.slice(i, i + 11);
      if (w === "10111010000" || w === "00001011101") score += 40;
    }
  }
  // Rule 2: 2×2 same-colour blocks
  for (let r = 0; r < size - 1; r++)
    for (let c = 0; c < size - 1; c++)
      if (modules[r][c] === modules[r][c + 1] &&
          modules[r][c] === modules[r + 1][c] &&
          modules[r][c] === modules[r + 1][c + 1]) score += 3;
  // Rule 4: dark-module proportion deviation from 50% in 5% steps
  const dark = modules.flat().filter(Boolean).length;
  const percent = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(percent - 50) / 5) * 10;
  return score;
}

export function encodeQr(text: string): QrMatrix {
  const { version, final } = qrCodewords(text);
  let best: QrMatrix | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let mask = 0; mask < 8; mask++) {
    const modules = buildMatrix(version, final, mask);
    const score = penalty(modules);
    if (score < bestScore) {
      bestScore = score;
      best = { version, mask, size: modules.length, modules };
    }
  }
  return best!;
}
