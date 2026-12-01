import { BannerText } from '../../molecules/BannerText';
import { TaggedButton } from '../../molecules/TaggedButton';
import { createTrackingProps, type DataElb } from '../../../../shared/tagger';
import { assign } from '@walkeros/core';
import { kidsPromotion, type PromotionTags } from '../../data';

export interface PromotionBannerProps {
  headline: string;
  subtitle: string;
  buttonText: string;
  backgroundGradient?: string;
  promotion?: PromotionTags;
  onButtonClick?: () => void;
  dataElb?: DataElb;
}

/** A banner promotion: seen once per page load, clicked through its button. */
export const PromotionBanner = ({
  headline,
  subtitle,
  buttonText,
  backgroundGradient = 'from-surface-2 to-surface',
  promotion = kidsPromotion,
  onButtonClick,
  dataElb,
}: PromotionBannerProps) => {
  const trackingProps = createTrackingProps(
    assign(
      {
        entity: 'promotion',
        trigger: 'impression',
        action: 'visible',
        data: { ...promotion },
      },
      dataElb,
    ),
    'PromotionBanner',
  );

  return (
    <div
      {...trackingProps}
      className={`bg-gradient-to-r ${backgroundGradient} mx-6 my-8 rounded-xl border border-border p-8 md:p-12`}
    >
      <div className="max-w-4xl mx-auto flex flex-col md:flex-row items-center justify-between space-y-6 md:space-y-0">
        <div className="text-center md:text-left">
          <BannerText headline={headline} subtitle={subtitle} />
        </div>

        <div className="flex-shrink-0">
          <TaggedButton
            label={buttonText}
            primary={true}
            onClick={onButtonClick}
            dataElb={{ action: 'click' }}
          />
        </div>
      </div>
    </div>
  );
};
