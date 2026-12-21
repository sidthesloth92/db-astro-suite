/**
 * Roughly how many pixels the TIFF decoder converts per band. A band is a run
 * of whole strips or tile rows, so the full-depth copy of the image is never
 * held in memory at once and the page keeps painting between bands.
 */
export const TIFF_BAND_TARGET_PIXELS = 4_000_000;

/** TIFF PhotometricInterpretation: grayscale where zero is white. */
export const TIFF_PHOTOMETRIC_WHITE_IS_ZERO = 0;

/** TIFF PhotometricInterpretation: grayscale where zero is black. */
export const TIFF_PHOTOMETRIC_BLACK_IS_ZERO = 1;

/** TIFF PhotometricInterpretation: red, green, blue samples. */
export const TIFF_PHOTOMETRIC_RGB = 2;

/** TIFF SampleFormat: unsigned integer samples. */
export const TIFF_SAMPLE_FORMAT_UINT = 1;

/** TIFF SampleFormat: IEEE floating point samples. */
export const TIFF_SAMPLE_FORMAT_FLOAT = 3;

/** Unsigned integer depths (bits per sample) the decoder converts. */
export const TIFF_UINT_BIT_DEPTHS: readonly number[] = [8, 16, 32];

/** Floating point depths (bits per sample) the decoder converts. */
export const TIFF_FLOAT_BIT_DEPTHS: readonly number[] = [16, 32, 64];

/**
 * Full-scale values a floating point TIFF is matched against when its data
 * is clearly not the usual 0 to 1, smallest first: 8-bit style, then 16-bit
 * style.
 */
export const TIFF_FLOAT_FULL_SCALE_CANDIDATES: readonly number[] = [255, 65535];

/**
 * Share of a known full scale the largest sample must reach before a
 * floating point TIFF is read as storing that range. Below it the file is
 * read as the usual 0 to 1, with anything above 1 clipped.
 */
export const TIFF_FLOAT_FULL_SCALE_MIN_FILL = 0.25;

/** TIFF Compression tag value for LZW. */
export const TIFF_COMPRESSION_LZW = 5;

/** LZW code that tells the decoder to empty its string table. */
export const LZW_CLEAR_CODE = 256;

/** LZW code that ends a strip's data. */
export const LZW_END_CODE = 257;

/** First LZW code available for a table entry, after the two control codes. */
export const LZW_FIRST_FREE_CODE = 258;

/** Narrowest LZW code, in bits. Every strip starts here. */
export const LZW_MIN_CODE_BITS = 9;

/** Widest LZW code, in bits. */
export const LZW_MAX_CODE_BITS = 12;

/** Number of entries the LZW string table can hold (2 to the 12th). */
export const LZW_TABLE_SIZE = 4096;

/** Smallest output buffer the LZW decoder starts with, in bytes. */
export const LZW_MIN_OUTPUT_BYTES = 1024;

/**
 * Largest starting buffer the LZW decoder takes on trust, as a multiple of
 * the compressed size. The size hint comes from the file's own header, and a
 * single-strip file may state its strip height as "everything" (4294967295
 * rows), which is not a size anyone can allocate. Past this the buffer starts
 * smaller and grows as the data arrives.
 */
export const LZW_MAX_HINT_RATIO = 16;
