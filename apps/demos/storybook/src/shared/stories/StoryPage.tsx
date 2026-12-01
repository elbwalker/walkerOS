import type { ComponentType } from 'react';
import { ConsentBanner } from '../consent';
import type { DemoPageProps } from '../controls';
import { LanguageProvider } from '../language';
import { storyElb, useStoryControls } from './useStoryControls';

export interface StoryPageProps {
  Page: ComponentType<DemoPageProps>;
}

/**
 * A page story as the demo site runs the page: the page with controls in
 * story state and the consent banner beside it, sending to the addon's
 * collector. Nothing is remembered between story loads.
 */
export const StoryPage = ({ Page }: StoryPageProps) => {
  const controls = useStoryControls();
  return (
    <LanguageProvider language={controls.language}>
      <Page controls={controls} />
      <ConsentBanner getElb={storyElb} />
    </LanguageProvider>
  );
};
