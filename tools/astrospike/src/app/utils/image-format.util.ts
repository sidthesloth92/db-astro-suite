import {
  SUPPORTED_IMAGE_MIME_TYPES,
  TIFF_FILE_EXTENSIONS,
  TIFF_MIME_TYPES,
} from '../constants/image-load.constants';
import { ImageFileFormat } from '../models/image-file-format.types';

/**
 * Works out how a file must be decoded, or null when the loader cannot read
 * it at all.
 *
 * The MIME type decides for PNG and JPEG. A TIFF is recognised by its MIME
 * type or, because some systems report none for it, by its file name.
 * @param file The user-supplied file.
 */
export function imageFileFormat(file: File): ImageFileFormat | null {
  if (SUPPORTED_IMAGE_MIME_TYPES.includes(file.type)) {
    return 'native';
  }
  const name = file.name.toLowerCase();
  const hasTiffName = TIFF_FILE_EXTENSIONS.some((extension) => name.endsWith(extension));
  if (TIFF_MIME_TYPES.includes(file.type) || (file.type === '' && hasTiffName)) {
    return 'tiff';
  }
  return null;
}
