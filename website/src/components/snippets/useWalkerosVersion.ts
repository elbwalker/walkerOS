import useDocusaurusContext from '@docusaurus/useDocusaurusContext';

// Set in docusaurus.config.ts from website/package.json. Without it a page
// would publish a URL for no release, so the build fails instead.
export function useWalkerosVersion(): string {
  const { siteConfig } = useDocusaurusContext();
  const version = siteConfig.customFields?.walkerosVersion;
  if (typeof version !== 'string')
    throw new Error('customFields.walkerosVersion is not set');
  return version;
}
