/**
 * Image MIME types the browser decodes natively through `createImageBitmap`.
 */
export const SUPPORTED_IMAGE_MIME_TYPES: readonly string[] = ['image/png', 'image/jpeg'];

/**
 * MIME types browsers report for a TIFF file. TIFFs are decoded by the lazily
 * loaded decoder in `tiff-decode.util`, never by the browser.
 */
export const TIFF_MIME_TYPES: readonly string[] = ['image/tiff', 'image/x-tiff'];

/**
 * File name endings that mark a TIFF. Some systems hand a TIFF over with an
 * empty MIME type, so the name is the fallback signal.
 */
export const TIFF_FILE_EXTENSIONS: readonly string[] = ['.tif', '.tiff'];

/**
 * Value of the file picker's `accept` attribute: every type the loader reads.
 */
export const IMAGE_FILE_ACCEPT = 'image/png,image/jpeg,image/tiff,.tif,.tiff';
