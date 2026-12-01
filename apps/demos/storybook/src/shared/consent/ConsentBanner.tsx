import type { PageElb } from '../controls';
import { useText } from '../language';
import { ConsentBar } from './ConsentBar';
import { useDemoConsent } from './useDemoConsent';

export interface ConsentBannerProps {
  /** The page's elb at the moment of sending: the queue, walker.js, or the addon's. */
  getElb: () => PageElb | undefined;
  /** Remember the choice and the device id in localStorage (the site); stories keep both in memory. */
  persist?: boolean;
}

/**
 * The demo's consent tool, rendered beside a page by whoever runs it, as a CMP
 * script sits beside a real site. The only part of the demos that decides
 * consent: no page reads it. Sticky at the bottom of the viewport while
 * scrolling, it rests below the footer at the end, so it never covers it.
 */
export const ConsentBanner = ({ getElb, persist }: ConsentBannerProps) => {
  const consent = useDemoConsent(getElb, { persist });
  const t = useText();
  return (
    <section
      aria-label={t('Consent')}
      className="pointer-events-none sticky bottom-0 z-(--z-sticky) flex justify-center p-4"
    >
      <div className="pointer-events-auto max-w-full">
        <ConsentBar {...consent} />
      </div>
    </section>
  );
};
