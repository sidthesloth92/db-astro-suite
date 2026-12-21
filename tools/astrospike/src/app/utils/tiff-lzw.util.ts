import {
  LZW_CLEAR_CODE,
  LZW_END_CODE,
  LZW_FIRST_FREE_CODE,
  LZW_MAX_HINT_RATIO,
  LZW_MAX_CODE_BITS,
  LZW_MIN_CODE_BITS,
  LZW_MIN_OUTPUT_BYTES,
  LZW_TABLE_SIZE,
} from '../constants/tiff.constants';

/**
 * Decompresses one LZW-compressed TIFF strip or tile.
 *
 * This is the TIFF flavour of LZW: codes are packed most significant bit
 * first, and the code width grows one entry early (at 511, 1023 and 2047
 * entries). The string table holds the full 4096 entries, so a stream from a
 * writer that fills the table before clearing it decodes correctly. Should a
 * stream run on past a full table, no further entries are added and decoding
 * continues. A stream that stops without its end code is treated as complete.
 *
 * The output is written straight into a byte buffer that grows when the size
 * hint was too small, so a large strip never passes through a per-byte list.
 *
 * @param input The compressed bytes.
 * @param sizeHint Expected size of the decompressed data in bytes.
 * @returns The decompressed bytes, exactly as long as the data decoded.
 * @throws RangeError when the stream refers to a table entry that cannot exist.
 */
export function decodeTiffLzw(input: Uint8Array, sizeHint: number): Uint8Array<ArrayBuffer> {
  // One string table entry is the entry it extends plus one more byte.
  const prefix = new Uint16Array(LZW_TABLE_SIZE);
  const lastByte = new Uint8Array(LZW_TABLE_SIZE);
  const firstByte = new Uint8Array(LZW_TABLE_SIZE);
  const length = new Uint16Array(LZW_TABLE_SIZE);
  for (let code = 0; code < LZW_CLEAR_CODE; code++) {
    lastByte[code] = code;
    firstByte[code] = code;
    length[code] = 1;
  }

  // The hint is trusted only up to a multiple of the input size: it is read
  // from the file's header and can be absurd. See LZW_MAX_HINT_RATIO.
  const hint = Number.isFinite(sizeHint) && sizeHint > 0 ? Math.ceil(sizeHint) : 0;
  let out = new Uint8Array(
    Math.max(LZW_MIN_OUTPUT_BYTES, Math.min(hint, input.length * LZW_MAX_HINT_RATIO)),
  );
  let written = 0;
  let codeBits = LZW_MIN_CODE_BITS;
  let nextFree = LZW_FIRST_FREE_CODE;
  let previous = -1;
  let bitBuffer = 0;
  let bitCount = 0;
  let position = 0;

  for (;;) {
    while (bitCount < codeBits && position < input.length) {
      bitBuffer = (bitBuffer << 8) | input[position++];
      bitCount += 8;
    }
    if (bitCount < codeBits) {
      break; // Ran out of data without an end code.
    }
    const code = (bitBuffer >>> (bitCount - codeBits)) & ((1 << codeBits) - 1);
    bitCount -= codeBits;
    bitBuffer &= (1 << bitCount) - 1;

    if (code === LZW_END_CODE) {
      break;
    }
    if (code === LZW_CLEAR_CODE) {
      codeBits = LZW_MIN_CODE_BITS;
      nextFree = LZW_FIRST_FREE_CODE;
      previous = -1;
      continue;
    }

    let entry = code;
    if (previous === -1) {
      // The first code after a clear must be a plain byte.
      if (code > LZW_CLEAR_CODE) {
        throw new RangeError(`LZW stream starts with table code ${code}.`);
      }
    } else if (code < nextFree) {
      // A known string: the new entry is the previous string plus its first byte.
      if (nextFree < LZW_TABLE_SIZE) {
        prefix[nextFree] = previous;
        firstByte[nextFree] = firstByte[previous];
        lastByte[nextFree] = firstByte[code];
        length[nextFree] = length[previous] + 1;
        nextFree++;
      }
    } else if (code === nextFree && nextFree < LZW_TABLE_SIZE) {
      // The string being defined right now: previous string plus its own first byte.
      prefix[nextFree] = previous;
      firstByte[nextFree] = firstByte[previous];
      lastByte[nextFree] = firstByte[previous];
      length[nextFree] = length[previous] + 1;
      nextFree++;
    } else {
      throw new RangeError(`LZW stream refers to unknown table code ${code}.`);
    }

    const entryLength = length[entry];
    if (written + entryLength > out.length) {
      const grown = new Uint8Array(Math.max(out.length * 2, written + entryLength));
      grown.set(out.subarray(0, written));
      out = grown;
    }
    // A string is stored back to front (each entry points at the one it
    // extends), so it is written from its last byte to its first.
    for (let index = written + entryLength - 1; index >= written; index--) {
      out[index] = lastByte[entry];
      entry = prefix[entry];
    }
    written += entryLength;
    previous = code;

    // "Early change": the width grows one entry before the table would need it.
    if (nextFree >= (1 << codeBits) - 1 && codeBits < LZW_MAX_CODE_BITS) {
      codeBits++;
    }
  }

  return written === out.length ? out : out.slice(0, written);
}
