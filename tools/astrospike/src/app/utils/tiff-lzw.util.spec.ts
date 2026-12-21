import {
  LZW_CLEAR_CODE,
  LZW_END_CODE,
  LZW_FIRST_FREE_CODE,
  LZW_MAX_CODE_BITS,
  LZW_MIN_CODE_BITS,
  LZW_TABLE_SIZE,
} from '../constants/tiff.constants';
import { decodeTiffLzw } from './tiff-lzw.util';

/** One code to write and the bit width it is written at. */
type WrittenCode = readonly [code: number, bits: number];

/** Options for the spec's reference encoder. */
interface EncodeOptions {
  /** Emit a clear code and start over once the table is full (libtiff's habit). */
  clearWhenFull?: boolean;
  /** Finish with an end-of-information code. */
  withEndCode?: boolean;
}

/** Packs codes most significant bit first, padding the last byte with zeros. */
function packCodes(codes: readonly WrittenCode[]): Uint8Array {
  const bytes: number[] = [];
  let buffer = 0;
  let count = 0;
  for (const [code, bits] of codes) {
    buffer = (buffer << bits) | code;
    count += bits;
    while (count >= 8) {
      bytes.push((buffer >>> (count - 8)) & 0xff);
      count -= 8;
      buffer &= (1 << count) - 1;
    }
  }
  if (count > 0) {
    bytes.push((buffer << (8 - count)) & 0xff);
  }
  return Uint8Array.from(bytes);
}

/**
 * Reference TIFF LZW encoder, written from libtiff's encoder rather than from
 * the decoder under test: after each data code the table gains an entry, and
 * the width grows as soon as the next free code no longer fits ("early
 * change"). Unless asked to clear, it keeps going on a full table, which is
 * what Python's tifffile writes.
 */
function lzwCodes(data: Uint8Array, options: EncodeOptions = {}): WrittenCode[] {
  const { clearWhenFull = false, withEndCode = true } = options;
  const codes: WrittenCode[] = [];
  let bits = LZW_MIN_CODE_BITS;
  let nextFree = LZW_FIRST_FREE_CODE;
  let table = new Map<number, number>();
  codes.push([LZW_CLEAR_CODE, bits]);

  const emit = (code: number, key: number | null): void => {
    codes.push([code, bits]);
    if (nextFree < LZW_TABLE_SIZE) {
      if (key !== null) {
        table.set(key, nextFree);
      }
      nextFree++;
    }
    if (clearWhenFull && nextFree === LZW_TABLE_SIZE) {
      codes.push([LZW_CLEAR_CODE, bits]);
      table = new Map();
      nextFree = LZW_FIRST_FREE_CODE;
      bits = LZW_MIN_CODE_BITS;
      return;
    }
    if (nextFree > (1 << bits) - 1 && bits < LZW_MAX_CODE_BITS) {
      bits++;
    }
  };

  let current = -1;
  for (const byte of data) {
    if (current === -1) {
      current = byte;
      continue;
    }
    const key = current * 256 + byte;
    const known = table.get(key);
    if (known !== undefined) {
      current = known;
      continue;
    }
    emit(current, key);
    current = byte;
  }
  if (current !== -1) {
    emit(current, null);
  }
  if (withEndCode) {
    codes.push([LZW_END_CODE, bits]);
  }
  return codes;
}

/** Encodes bytes with the reference encoder. */
function encodeLzw(data: Uint8Array, options: EncodeOptions = {}): Uint8Array {
  return packCodes(lzwCodes(data, options));
}

/** Deterministic pseudo-random bytes, which compress poorly and fill the table fast. */
function noiseBytes(length: number, seed: number): Uint8Array {
  const bytes = new Uint8Array(length);
  let state = seed >>> 0;
  for (let i = 0; i < length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    bytes[i] = state >>> 24;
  }
  return bytes;
}

/** Bytes of an ASCII string. */
function ascii(text: string): Uint8Array {
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}

/** Codes written at the narrowest width. */
function nineBit(...codes: number[]): WrittenCode[] {
  return codes.map((code) => [code, LZW_MIN_CODE_BITS] as const);
}

describe('tiff-lzw.util', () => {
  describe('decodeTiffLzw', () => {
    it('should round-trip a short text with repeated runs', () => {
      const text = ascii('TOBEORNOTTOBEORTOBEORNOT#TOBEORNOTTOBEORTOBEORNOT');
      expect(decodeTiffLzw(encodeLzw(text), text.length)).toEqual(text);
    });

    it('should decode a code that refers to the entry being defined right now', () => {
      // A run of one byte makes the encoder emit each new entry immediately.
      const run = new Uint8Array(40).fill(0x41);
      const codes = lzwCodes(run);
      expect(codes.map(([code]) => code)).toContain(LZW_FIRST_FREE_CODE);
      expect(decodeTiffLzw(packCodes(codes), run.length)).toEqual(run);
    });

    it('should keep decoding a stream that fills the whole 4096-entry table and goes on without a clear', () => {
      const data = noiseBytes(20_000, 7);
      const codes = lzwCodes(data);
      const clearCount = codes.filter(([code]) => code === LZW_CLEAR_CODE).length;
      const dataCodeCount = codes.length - 2;
      // One clear at the start only, and far more data codes than table entries.
      expect(clearCount).toBe(1);
      expect(dataCodeCount).toBeGreaterThan(LZW_TABLE_SIZE);

      expect(decodeTiffLzw(packCodes(codes), data.length)).toEqual(data);
    });

    it('should decode a long compressible stream that crosses every code width and the full table', () => {
      const pattern = ascii('M31 Andromeda galaxy; M42 Orion nebula; M45 Pleiades. ');
      const data = new Uint8Array(60_000);
      for (let i = 0; i < data.length; i++) {
        data[i] = pattern[i % pattern.length] ^ (Math.floor(i / 997) & 0x07);
      }
      expect(decodeTiffLzw(encodeLzw(data), data.length)).toEqual(data);
    });

    it('should start over on a clear code from a writer that clears a full table', () => {
      const data = noiseBytes(20_000, 99);
      const codes = lzwCodes(data, { clearWhenFull: true });
      expect(codes.filter(([code]) => code === LZW_CLEAR_CODE).length).toBeGreaterThan(1);
      expect(decodeTiffLzw(packCodes(codes), data.length)).toEqual(data);
    });

    it('should empty the string table on a clear code', () => {
      // 258 means "AB" before the clear; after it, 258 is the entry being
      // defined from "C", which is "CC".
      const stream = packCodes(nineBit(LZW_CLEAR_CODE, 65, 66, 258, LZW_CLEAR_CODE, 67, 258, LZW_END_CODE));
      expect(decodeTiffLzw(stream, 16)).toEqual(ascii('ABABCCC'));
    });

    it('should ignore everything after the end-of-information code', () => {
      const stream = packCodes(nineBit(LZW_CLEAR_CODE, 65, LZW_END_CODE, 66, 67));
      expect(decodeTiffLzw(stream, 4)).toEqual(ascii('A'));
    });

    it('should treat a stream that stops without an end code as complete', () => {
      const data = ascii('no end code here, just the data');
      const stream = encodeLzw(data, { withEndCode: false });
      expect(decodeTiffLzw(stream, data.length)).toEqual(data);
    });

    it('should decode a stream that does not open with a clear code', () => {
      const stream = packCodes(nineBit(65, 66, 258, LZW_END_CODE));
      expect(decodeTiffLzw(stream, 4)).toEqual(ascii('ABAB'));
    });

    it('should widen codes one entry early, after the 254th code following a clear', () => {
      // 254 literal codes take the table to entry 511, so the 255th code is
      // already read 10 bits wide.
      const literals = Array.from({ length: 255 }, (_, i) => i % 200);
      const codes: WrittenCode[] = [
        [LZW_CLEAR_CODE, 9],
        ...literals.slice(0, 254).map((code) => [code, 9] as const),
        [literals[254], 10],
        [LZW_END_CODE, 10],
      ];
      expect(decodeTiffLzw(packCodes(codes), literals.length)).toEqual(Uint8Array.from(literals));
    });

    it('should reject a stream whose first code after a clear is a table code', () => {
      const stream = packCodes(nineBit(LZW_CLEAR_CODE, 300, LZW_END_CODE));
      expect(() => decodeTiffLzw(stream, 8)).toThrowError(RangeError);
    });

    it('should reject a code beyond the entry being defined', () => {
      const stream = packCodes(nineBit(LZW_CLEAR_CODE, 65, 400, LZW_END_CODE));
      expect(() => decodeTiffLzw(stream, 8)).toThrowError(RangeError);
    });

    it('should return an empty result for an empty stream', () => {
      expect(decodeTiffLzw(new Uint8Array(0), 100).length).toBe(0);
    });

    describe('output size hint', () => {
      const data = noiseBytes(5_000, 3);
      const stream = encodeLzw(data);

      it('should grow past a hint that is far too small', () => {
        expect(decodeTiffLzw(stream, 1)).toEqual(data);
      });

      it('should trim to the decoded length when the hint is too large', () => {
        const decoded = decodeTiffLzw(stream, data.length * 3);
        expect(decoded.length).toBe(data.length);
        expect(decoded).toEqual(data);
      });

      it('should ignore a hint that is not a usable size', () => {
        for (const hint of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
          expect(decodeTiffLzw(stream, hint)).toEqual(data);
        }
      });

      it('should cope with an absurd hint from a single-strip header', () => {
        // 4294967295 rows of 1000 bytes: never allocated, never trusted.
        expect(decodeTiffLzw(stream, 4_294_967_295 * 1000)).toEqual(data);
      });

      it('should hand back a buffer exactly as long as the decoded data', () => {
        for (const hint of [1, data.length, data.length * 3]) {
          const decoded = decodeTiffLzw(stream, hint);
          expect(decoded.buffer.byteLength).toBe(data.length);
        }
      });
    });
  });
});
