import { useState } from 'react';
import type { WalkerOS } from '@walkeros/core';
import { Button } from '../../atoms/Button';
import { Icon } from '../../atoms/Icon';
import { useText } from '../../language';
import { tagger } from '../../tagger';
import { StatusMessage } from '../StatusMessage';

export interface ShareButtonProps {
  /** The anchor of the shared section on this page, such as `watch`. */
  hash: string;
  /** Properties only Share's own click carries, such as `method`. */
  scoped?: WalkerOS.Properties;
  className?: string;
}

type Shared = { copied: true } | { copied: false; reason: string };

const reasonOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * Share copies the link to `#hash` on this page, without the demo user, and
 * says whether the copy worked. Its `click:share` sends the share event of
 * the entity around it, whatever the copy does.
 */
export const ShareButton = ({
  hash,
  scoped,
  className = '',
}: ShareButtonProps) => {
  const t = useText();
  const [shared, setShared] = useState<Shared>();
  const tags = tagger().action('click', 'share');
  if (scoped) tags.scoped(scoped);

  const share = () => {
    const clipboard = window.navigator.clipboard;
    if (!clipboard) {
      setShared({
        copied: false,
        reason: 'this browser offers no clipboard here.',
      });
      return;
    }
    const { origin, pathname } = window.location;
    clipboard.writeText(`${origin}${pathname}#${hash}`).then(
      () => setShared({ copied: true }),
      (error: unknown) => setShared({ copied: false, reason: reasonOf(error) }),
    );
  };

  return (
    <div className={`flex flex-wrap items-center gap-3 ${className}`}>
      <Button variant="secondary" onClick={share} {...tags.get()}>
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
  );
};
