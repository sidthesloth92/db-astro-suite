/** Rounds to a single decimal place. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Rounds to 3 significant figures so large light-year counts stay legible. */
function round3sig(value: number): number {
  if (value < 1000) {
    return Math.round(value);
  }
  const factor = Math.pow(10, Math.floor(Math.log10(value)) - 2);
  return Math.round(value / factor) * factor;
}

/**
 * Formats a distance in light-years into a compact label using three units:
 * plain **ly** below a million (comma-grouped, rounded to 3 significant
 * figures), **Mly** (million ly), and **Bly** (billion ly). Returns an empty
 * string for a missing or non-positive value so callers can bind it directly.
 *
 * @param ly Distance in light-years.
 */
export function formatLightYears(ly: number | null | undefined): string {
  if (ly == null || !Number.isFinite(ly) || ly <= 0) {
    return '';
  }
  if (ly < 1_000_000) {
    return `${round3sig(ly).toLocaleString('en-US')} ly`;
  }
  if (ly < 1_000_000_000) {
    return `${round1(ly / 1_000_000)} Mly`;
  }
  return `${round1(ly / 1_000_000_000)} Bly`;
}

/**
 * Formats a distance in light-years in full words, for sentences and the
 * detail pane: "2,540 light-years" below a million (comma-grouped, rounded to
 * 3 significant figures), "23.1 million light-years", "2.1 billion
 * light-years". The unit is chosen after rounding, so a value never reads
 * "1,000,000 light-years" or "1000 million light-years". Returns an empty
 * string for a missing or non-positive value.
 *
 * @param ly Distance in light-years.
 */
export function formatLightYearsLong(ly: number | null | undefined): string {
  if (ly == null || !Number.isFinite(ly) || ly <= 0) {
    return '';
  }
  const rounded = round3sig(ly);
  if (rounded < 1_000_000) {
    return `${rounded.toLocaleString('en-US')} ${rounded === 1 ? 'light-year' : 'light-years'}`;
  }
  const millions = round1(ly / 1_000_000);
  if (millions < 1000) {
    return `${millions} million light-years`;
  }
  return `${round1(ly / 1_000_000_000)} billion light-years`;
}
