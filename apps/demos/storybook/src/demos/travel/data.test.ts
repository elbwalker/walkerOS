import { dayFrom } from './data';

// Noon on the last day of a month: the next day is in the next month, and
// month and day need their leading zeros.
test('dayFrom counts local calendar days', () => {
  expect(dayFrom(1, new Date(2030, 0, 31, 12))).toBe('2030-02-01');
});
