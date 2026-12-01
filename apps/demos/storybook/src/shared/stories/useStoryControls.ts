import { useState } from 'react';
import { elbAtApplyFrom, type DemoControls, type PageElb } from '../controls';
import type { Language } from '../language';
import type { PersonaKey } from '../personas';

// The Storybook addon starts the collector in the preview and exposes its
// browser source's elb here. It is missing until the addon has started (or
// when it failed to).
declare global {
  interface Window {
    __storybookElb?: PageElb;
  }
}

/**
 * The addon's elb right now. It appears after the page's first render, so the
 * consent banner and ViewSource look it up when they send.
 */
export const storyElb = () => window.__storybookElb;
const elbAtApply = elbAtApplyFrom(storyElb);

/**
 * Demo controls for a page story: persona and language in story state (a
 * persona switch only re-renders, nothing reloads).
 */
export function useStoryControls(): DemoControls {
  const [persona, setPersona] = useState<PersonaKey>('anonymous');
  const [language, setLanguage] = useState<Language>('en');

  return {
    persona,
    onPersonaSwitch: setPersona,
    language,
    onLanguageToggle: setLanguage,
    elb: elbAtApply,
  };
}
