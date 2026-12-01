/**
 * Events every kit page sends beyond its contract, each with why it stays.
 * The contract test fails on an extra a page sends without declaring it here
 * or in its own `extras.ts`; the live page never blocks one.
 */
export const kitExtras: Record<string, string> = {
  'page read':
    'reached the end: the scroll trigger, and an action without an entity is a page event',
};
