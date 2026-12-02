import { assign } from '@walkeros/core';
import { Heading } from '../../../../shared/atoms/Heading';
import { Link } from '../../../../shared/atoms/Link';
import { Text } from '../../../../shared/atoms/Text';
import { useText } from '../../../../shared/language';
import type { PromotionContent } from '../../data';
import { propertyProps } from '../../tagging';
import {
  createTrackingProps,
  tagger,
  type DataElb,
} from '../../../../shared/tagger';

export interface PromotionCardProps extends PromotionContent {
  dataElb?: DataElb;
}

// Each button names itself as `cta`, in English whatever the page language.
// Scoped (`data-elb_`): only the button's own click carries it, never
// `promotion visible`.
const ctaProps = (cta: string) =>
  tagger().action('click', 'click').scoped({ cta }).get();

export const PromotionCard = ({
  id,
  name,
  slot,
  text,
  category,
  primaryCta,
  secondaryCta,
  dataElb,
}: PromotionCardProps) => {
  // The name is tagged as `#innerText`: its event carries the shown text,
  // English or Elbish. `impression`: seen once per page load, however often
  // the presenter scrolls past.
  const t = useText();
  const trackingProps = createTrackingProps(
    assign(
      {
        entity: 'promotion',
        trigger: 'impression',
        action: 'visible',
        data: { id, slot, category },
      },
      dataElb,
    ),
  );

  return (
    <div
      {...trackingProps}
      className="relative isolate overflow-hidden rounded-xl border border-border bg-surface px-6 py-24 text-center"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 size-[64rem] -translate-x-1/2 -translate-y-1/2 bg-[radial-gradient(closest-side,var(--glow),transparent)]"
      />
      <Heading
        level={2}
        variant="heading-lg"
        className="relative mx-auto max-w-2xl"
        {...propertyProps('promotion', { name: '#innerText' })}
      >
        {t(name)}
      </Heading>
      <Text variant="lead" className="relative mx-auto mt-6 max-w-xl">
        {t(text)}
      </Text>
      <div className="relative mt-10 flex items-center justify-center gap-6">
        <Link variant="primary" {...ctaProps(primaryCta)}>
          {t(primaryCta)}
        </Link>
        <Link variant="link" {...ctaProps(secondaryCta)}>
          {t(secondaryCta)} <span aria-hidden="true">→</span>
        </Link>
      </div>
    </div>
  );
};
