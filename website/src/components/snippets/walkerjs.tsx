import React from 'react';
import { CodeSnippet } from '@walkeros/explorer';
import { useWalkerosVersion } from './useWalkerosVersion';
import { walkerjsPinnedUrl, walkerjsUrl } from './walkerjs-url';

export { WALKERJS_HOST, walkerjsPinnedUrl, walkerjsUrl } from './walkerjs-url';

/** The one-line install for the current release line. */
export function WalkerjsSnippet(): React.JSX.Element {
  const url = walkerjsUrl(useWalkerosVersion());
  return (
    <CodeSnippet
      code={`<script async src="${url}"></script>`}
      language="html"
    />
  );
}

type WalkerjsUrlProps = {
  /** The exact release instead of the release line. */
  pinned?: boolean;
};

/** The file's URL as inline code. */
export function WalkerjsUrl({
  pinned = false,
}: WalkerjsUrlProps): React.JSX.Element {
  const version = useWalkerosVersion();
  return (
    <code>{pinned ? walkerjsPinnedUrl(version) : walkerjsUrl(version)}</code>
  );
}
