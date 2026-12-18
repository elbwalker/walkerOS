import { Heading } from '../../../../shared/atoms/Heading';
import { Text } from '../../../../shared/atoms/Text';
import type { DemoControls } from '../../../../shared/controls';
import { useText } from '../../../../shared/language';
import { ShareButton } from '../../../../shared/molecules/ShareButton';
import { createTrackingProps } from '../../../../shared/tagger';
import { hero, video } from '../../data';
import { VideoPlayer } from '../VideoPlayer';

export interface WatchSectionProps {
  controls: DemoControls;
}

/**
 * The page about one piece: its player, its title and Share. The section is
 * the `content` entity, viewed once per page load; Share sends `content share`.
 */
export const WatchSection = ({ controls }: WatchSectionProps) => {
  const t = useText();

  return (
    <section
      {...createTrackingProps({
        entity: 'content',
        trigger: 'impression',
        action: 'view',
        data: { id: video.id, type: 'video', title: video.title },
      })}
      className="mx-auto grid max-w-7xl gap-8 px-6 py-(--section-y) lg:grid-cols-[minmax(0,42rem)_1fr]"
    >
      <VideoPlayer video={video} elb={controls.elb} />
      <div>
        <Heading level={2} variant="heading-md">
          {t(hero.title)}
        </Heading>
        <Text variant="lead" className="mt-2">
          {t(hero.subtitle)}
        </Text>
        <Text variant="small" className="mt-2 font-mono tabular-nums">
          0:{String(video.duration).padStart(2, '0')}
        </Text>
        <ShareButton hash="watch" className="mt-6" />
      </div>
    </section>
  );
};
