/** A tagged value as the page shows it, such as `Full-time` for `full-time`. */
export const shown = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1);
