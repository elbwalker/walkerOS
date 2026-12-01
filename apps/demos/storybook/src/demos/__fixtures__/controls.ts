import type { DemoControls } from '../../shared/controls';

const noop = () => {};

/**
 * The default demo controls (Anonymous, English) with no-op
 * callbacks, for rendering a page in a test.
 */
export function testControls(
  overrides: Partial<DemoControls> = {},
): DemoControls {
  return {
    persona: 'anonymous',
    onPersonaSwitch: noop,
    language: 'en',
    onLanguageToggle: noop,
    elb: async () => ({ ok: true }),
    ...overrides,
  };
}
