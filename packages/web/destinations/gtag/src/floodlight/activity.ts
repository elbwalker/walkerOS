/** The counting methods gtag.js knows, each with the values it counts by. */
export const METHODS = new Map<unknown, string[]>([
  ['standard', []],
  ['unique', []],
  ['per_session', ['session_id']],
  ['transactions', ['value', 'transaction_id']],
  ['items_sold', ['value', 'transaction_id', 'quantity']],
]);

/** The form `validate` accepts; gtag.js also takes the method in capitals. */
export const ACTIVITY = new RegExp(
  `^[^/+]+/[^/+]+\\+(${[...METHODS.keys()].join('|')})$`,
);
