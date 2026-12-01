import { useState } from 'react';
import { Button } from '../../../../shared/atoms/Button';
import { Heading } from '../../../../shared/atoms/Heading';
import { Icon } from '../../../../shared/atoms/Icon';
import { Text } from '../../../../shared/atoms/Text';
import type { DemoControls } from '../../../../shared/controls';
import { useText } from '../../../../shared/language';
import { StatusMessage } from '../../../../shared/molecules/StatusMessage';
import { createTrackingProps } from '../../../../shared/tagger';
import { hero, video } from '../../data';
import { VideoPlayer } from '../VideoPlayer';

export interface WatchSectionProps {
  controls: DemoControls;
}

type Shared = { copied: true } | { copied: false; reason: string };

// The link to this section on this page, without the demo user.
const watchLink = (location: Location) =>
  `${location.origin}${location.pathname}#watch`;

const reasonOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * The page about one piece: its player, its title and Share. The section is
 * the `content` entity, viewed once per page load; Share sends `content share`
 * by its tag whatever the copy does, and says when the copy failed.
 */
export const WatchSection = ({ controls }: WatchSectionProps) => {
  const t = useText();
  const [shared, setShared] = useState<Shared>();

  const share = () => {
    const clipboard = window.navigator.clipboard;
    if (!clipboard) {
      setShared({
        copied: false,
        reason: 'this browser offers no clipboard here.',
      });
      return;
    }
    clipboard.writeText(watchLink(window.location)).then(
      () => setShared({ copied: true }),
      (error: unknown) => setShared({ copied: false, reason: reasonOf(error) }),
    );
  };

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
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            onClick={share}
            {...createTrackingProps({ trigger: 'click', action: 'share' })}
          >
            <Icon name="share" className="size-5" />
            {t('Share')}
          </Button>
          {shared?.copied === true && (
            <StatusMessage tone="success" role="status">
              {t('Link copied')}
            </StatusMessage>
          )}
          {shared?.copied === false && (
            // A system notice, never translated: what went wrong stays readable.
            <StatusMessage tone="warning" role="alert">
              Link not copied: {shared.reason}
            </StatusMessage>
          )}
        </div>
      </div>
    </section>
  );
};
