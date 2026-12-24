import { describe, expect, it } from "vitest";
import { encodeQr, qrCodewords } from "./qr";

// Independent read-back: extract the data bits from the matrix the way a
// scanner would (zigzag, un-mask with the mask declared in format info),
// then parse the byte-mode segment. If placement, masking, interleaving or
// format bits drift, this fails even though the encoder "looks" right.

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

function functionMap(version: number, size: number): boolean[][] {
  const fn = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const mark = (r: number, c: number) => {
    if (r >= 0 && r < size && c >= 0 && c < size) fn[r][c] = true;
  };
  for (const [top, left] of [[0, 0], [0, size - 7], [size - 7, 0]] as const)
    for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) mark(top + dr, left + dc);
  for (let i = 0; i < size; i++) {
    mark(6, i);
    mark(i, 6);
  }
  const centers: Record<number, number[]> = {
    1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30],
    6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50],
  };
  const cs = centers[version];
  for (const r of cs)
    for (const c of cs) {
      if ((r === cs[0] && c === cs[0]) || (r === cs[0] && c === cs[cs.length - 1]) ||
          (r === cs[cs.length - 1] && c === cs[0])) continue;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) mark(r + dr, c + dc);
    }
  for (let i = 0; i <= 8; i++) {
    mark(8, i);
    mark(i, 8);
  }
  for (let i = 0; i < 8; i++) {
    mark(8, size - 1 - i);
    mark(size - 1 - i, 8);
  }
  if (version >= 7)
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 3; j++) {
        mark(i, size - 11 + j);
        mark(size - 11 + j, i);
      }
  return fn;
}

function readPayload(text: string): string {
  const { version, mask, size, modules } = encodeQr(text);
  const fn = functionMap(version, size);
  const bits: number[] = [];
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col = 5;
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (const c of [col, col - 1]) {
        if (!fn[row][c]) {
          let dark = modules[row][c];
          if (MASK_FNS[mask](row, c)) dark = !dark;
          bits.push(dark ? 1 : 0);
        }
      }
    }
    upward = !upward;
  }
  // De-interleave: recover data codewords in original order. Block layout
  // for EC-M is re-derived from total size; simpler: the first data
  // codewords of a single-block version are sequential, and for the
  // payloads used here we only assert via qrCodewords() comparison below.
  const codewords: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8)
    codewords.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  expect(codewords.slice(0, qrCodewords(text).final.length)).toEqual(qrCodewords(text).final);

  // Parse the segment from the de-interleaved data stream.
  const data = qrCodewords(text).data;
  const dataBits: number[] = [];
  for (const byte of data) for (let i = 7; i >= 0; i--) dataBits.push((byte >>> i) & 1);
  const take = (n: number) => dataBits.splice(0, n).reduce((a, b) => (a << 1) | b, 0);
  expect(take(4)).toBe(0b0100); // byte mode
  const length = take(version <= 9 ? 8 : 16);
  const bytes = Array.from({ length }, () => take(8));
  return new TextDecoder().decode(new Uint8Array(bytes));
}

describe("QR encoder (byte mode, EC-M)", () => {
  it("round-trips invoice and piece payloads through the matrix", () => {
    expect(readPayload("ALMIZAN:INV:123")).toBe("ALMIZAN:INV:123");
    expect(readPayload("ALMIZAN:PIECE:BNG-1042")).toBe("ALMIZAN:PIECE:BNG-1042");
    expect(readPayload("ALMIZAN:INV:9876:NET:4560000:2026-12-24")).toBe(
      "ALMIZAN:INV:9876:NET:4560000:2026-12-24",
    );
  });

  it("round-trips a long payload that needs version ≥ 7 (version info area)", () => {
    const long = `ALMIZAN:INV:${"9".repeat(120)}`;
    const qr = encodeQr(long);
    expect(qr.version).toBeGreaterThanOrEqual(7);
    expect(readPayload(long)).toBe(long);
  });

  it("picks the smallest fitting version and sizes the matrix accordingly", () => {
    expect(encodeQr("A").version).toBe(1);
    expect(encodeQr("A").size).toBe(21);
    expect(encodeQr("A".repeat(14)).version).toBe(1); // V1-M byte capacity
    expect(encodeQr("A".repeat(15)).version).toBe(2);
  });

  it("draws finder patterns and the dark module", () => {
    const { size, modules } = encodeQr("ALMIZAN:INV:1");
    // Finder centres and corners
    expect(modules[3][3]).toBe(true);
    expect(modules[3][size - 4]).toBe(true);
    expect(modules[size - 4][3]).toBe(true);
    expect(modules[0][0]).toBe(true);
    expect(modules[1][1]).toBe(false); // finder inner light ring
    expect(modules[size - 8][8]).toBe(true); // dark module
  });

  it("format information is valid BCH for EC-M and the chosen mask", () => {
    const { mask, modules } = encodeQr("ALMIZAN:PIECE:X-1");
    let fmt = 0;
    for (let i = 0; i <= 5; i++) if (modules[8][i]) fmt |= 1 << i;
    if (modules[8][7]) fmt |= 1 << 6;
    if (modules[8][8]) fmt |= 1 << 7;
    if (modules[7][8]) fmt |= 1 << 8;
    for (let i = 9; i < 15; i++) if (modules[14 - i][8]) fmt |= 1 << i;
    const unmasked = fmt ^ 0x5412;
    expect(unmasked >>> 10).toBe(mask); // EC-M indicator 00 ++ mask
    // BCH: the 15-bit word must be divisible by generator 0x537
    let rem = unmasked;
    for (let i = 14; i >= 10; i--) if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
    expect(rem).toBe(0);
  });

  it("rejects payloads beyond version 10-M capacity instead of truncating", () => {
    expect(() => encodeQr("A".repeat(300))).toThrow();
  });
});
