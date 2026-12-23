/**
 * Normalises a CSS colour, as a browser reports it for a custom property, to a
 * plain lower-case `#rrggbb` string. Accepts `#rgb`, `#rrggbb` and `#rrggbbaa`
 * in any case, and the `rgb()` / `rgba()` functional notation with comma or
 * space separators and number or percentage channels. Surrounding whitespace
 * is ignored and any alpha is dropped.
 *
 * Returns `null` for an empty value or any other notation (keywords, `hsl()`,
 * `color()`), so the caller can decide on a fallback.
 *
 * @param raw The value to normalise, e.g. a padded three-digit hex or `"rgb(10, 20, 30)"`.
 */
export function normalizeHexColor(raw: string): string | null {
  const value = raw.trim().toLowerCase();

  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value)?.[1];
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex.slice(0, 6);
    return `#${full}`;
  }

  const channels = /^rgba?\(\s*([\d.]+%?)[\s,]+([\d.]+%?)[\s,]+([\d.]+%?)\s*(?:[,/]\s*[\d.]+%?\s*)?\)$/.exec(
    value,
  );
  if (!channels) {
    return null;
  }
  const bytes = channels.slice(1, 4).map((channel) => {
    const amount = parseFloat(channel);
    const byte = channel.endsWith('%') ? (amount / 100) * 255 : amount;
    return Math.round(Math.min(255, Math.max(0, byte)));
  });
  if (bytes.some((byte) => Number.isNaN(byte))) {
    return null;
  }
  return `#${bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * A colour at the given opacity, as `#rrggbbaa`: the plain-hex form the image
 * exporter captures reliably (it does not resolve `color-mix()`). A colour
 * that is not hex or `rgb()` is returned unchanged.
 *
 * @param color The colour, e.g. `#9be8f5`.
 * @param alpha Opacity from 0 to 1.
 */
export function withHexAlpha(color: string, alpha: number): string {
  const hex = normalizeHexColor(color);
  if (!hex) {
    return color;
  }
  const byte = Math.round(Math.min(1, Math.max(0, alpha)) * 255);
  return `${hex}${byte.toString(16).padStart(2, '0')}`;
}
