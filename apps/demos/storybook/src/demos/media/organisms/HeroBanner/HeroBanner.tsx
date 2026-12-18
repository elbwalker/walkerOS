import { Image } from '../../../../shared/atoms/Image';
import { BannerText } from '../../../../shared/molecules/BannerText';
import { TaggedButton } from '../../../../shared/molecules/TaggedButton';
import type { PromotionTags } from '../../../../shared/organisms/PromotionBanner';
import { createTrackingProps, type DataElb } from '../../../../shared/tagger';
import { assign } from '@walkeros/core';
import { heroPromotion } from '../../data';

export interface HeroBannerProps {
  title: string;
  subtitle: string;
  buttonText: string;
  /** Where the call to action leads, an in-page anchor such as `#watch`. */
  ctaHref?: string;
  promotion?: PromotionTags;
  onButtonClick?: () => void;
  dataElb?: DataElb;
}

/**
 * The hero: an internal promotion of a featured piece. Seen once per page
 * load (`impression`), clicked through its call to action.
 */
export const HeroBanner = ({
  title,
  subtitle,
  buttonText,
  ctaHref,
  promotion = heroPromotion,
  onButtonClick,
  dataElb,
}: HeroBannerProps) => {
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
    'HeroBanner',
  );

  return (
    <div
      {...trackingProps}
      className="relative h-96 md:h-[500px] overflow-hidden"
    >
      {/* Background Image */}
      <div className="absolute inset-0">
        <Image type="banner" className="w-full h-full" />
      </div>

      {/* Overlay: the page ground fades into the image, so the text reads in both themes */}
      <div className="absolute inset-0 bg-gradient-to-r from-bg via-bg/80 to-bg/20" />

      {/* Content */}
      <div className="relative h-full max-w-7xl mx-auto px-6 flex items-center">
        <div className="max-w-2xl space-y-6">
          <BannerText headline={title} subtitle={subtitle} />
          <TaggedButton
            label={buttonText}
            primary={true}
            href={ctaHref}
            onClick={onButtonClick}
            dataElb={{ action: 'click' }}
          />
        </div>
      </div>
    </div>
  );
};
