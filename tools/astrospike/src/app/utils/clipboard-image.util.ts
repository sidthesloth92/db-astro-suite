import { imageFileFormat } from './image-format.util';

/**
 * Picks the image a paste carries, or null when it carries none.
 *
 * A file the loader can read wins. Failing that, any other image file is
 * returned so the loader can explain that its type is not supported, instead
 * of the paste appearing to do nothing.
 * @param data The paste event's clipboard payload.
 */
export function imageFileFromClipboard(data: DataTransfer | null): File | null {
  if (data === null) {
    return null;
  }
  const files = Array.from(data.files);
  return (
    files.find((file) => imageFileFormat(file) !== null) ??
    files.find((file) => file.type.startsWith('image/')) ??
    null
  );
}
