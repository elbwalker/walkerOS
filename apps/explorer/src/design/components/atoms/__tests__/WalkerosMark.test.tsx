import React from 'react';
import { render } from '@testing-library/react';
import { WalkerosMark } from '../WalkerosMark';

describe('WalkerosMark', () => {
  // Decorative beside a name; read as one image when the caller titles it.
  it.each([
    { title: undefined, hidden: 'true', role: null, name: null },
    { title: 'walkerOS', hidden: null, role: 'img', name: 'walkerOS' },
  ])(
    'with title $title it is drawn inline in currentColor',
    ({ title, hidden, role, name }) => {
      const svg = render(<WalkerosMark title={title} />).container
        .firstElementChild;
      expect(svg?.tagName).toBe('svg');
      expect(svg?.getAttribute('viewBox')).toBe('0 0 216.28 157.85');
      expect(svg?.getAttribute('fill')).toBe('currentColor');
      expect(svg?.querySelectorAll('path')).toHaveLength(3);
      expect(svg?.getAttribute('aria-hidden')).toBe(hidden);
      expect(svg?.getAttribute('role')).toBe(role);
      expect(svg?.querySelector('title')?.textContent ?? null).toBe(name);
    },
  );
});
