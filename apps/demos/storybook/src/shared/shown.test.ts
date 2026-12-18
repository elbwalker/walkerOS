import { shown } from './shown';

it.each([
  { value: 'full-time', page: 'Full-time' },
  { value: 'experience', page: 'Experience' },
  { value: '', page: '' },
])('"$value" shows as "$page"', ({ value, page }) => {
  expect(shown(value)).toBe(page);
});
