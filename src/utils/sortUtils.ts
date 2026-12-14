const NATURAL_COLLATOR = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

/**
 * Compares two values using case-insensitive natural alphanumeric ordering
 * (alphabetical A-Z and numeric smaller-to-higher).
 */
export function compareNaturalAsc(
  a?: string | number | null,
  b?: string | number | null
): number {
  return NATURAL_COLLATOR.compare(String(a ?? '').trim(), String(b ?? '').trim());
}

/**
 * Returns a new array sorted in ascending natural alphanumeric order
 * without mutating the source array.
 */
export function sortOptionsAscending<T>(
  options: readonly T[] | undefined | null,
  getLabel: (item: T) => string | number | null | undefined
): T[] {
  if (!Array.isArray(options) || options.length === 0) return [];
  return [...options].sort((a, b) => compareNaturalAsc(getLabel(a), getLabel(b)));
}
