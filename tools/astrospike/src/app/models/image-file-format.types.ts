/**
 * How a supported image file is decoded: `native` by the browser (PNG and
 * JPEG), `tiff` by the lazily loaded TIFF decoder.
 */
export type ImageFileFormat = 'native' | 'tiff';
