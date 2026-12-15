/**
 * GA4 accepts event names that its own docs call invalid, spaces included, and
 * live properties report on them. Names are therefore left exactly as
 * configured unless `snakeCase` asks for the styling.
 */
export function normalizeEventName(
  eventName: string,
  snakeCase = true,
): string {
  if (!snakeCase) return eventName;

  return eventName.replace(/\s+/g, '_').toLowerCase();
}
