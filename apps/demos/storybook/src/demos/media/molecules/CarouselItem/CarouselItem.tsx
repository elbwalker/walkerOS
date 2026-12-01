import { Image, type ImageProps } from '../../../../shared/atoms/Image';
import { Text } from '../../../../shared/atoms/Text';
import { useText } from '../../../../shared/language';
import { createTrackingProps, type DataElb } from '../../../../shared/tagger';
import { assign } from '@walkeros/core';

export interface CarouselItemProps {
  /** The piece's id, sent with its format on a click. */
  id: string;
  contentType: string;
  title: string;
  type?: ImageProps['type'];
  alt?: string;
  onClick?: () => void;
  position?: number;
  dataElb?: DataElb;
}

export const CarouselItem = ({
  id,
  contentType,
  title,
  alt,
  onClick,
  type = 'thumbnail',
  position,
  dataElb,
}: CarouselItemProps) => {
  const t = useText();
  // A tile sends `content click`; no view of its own, since a row of tiles
  // in view says nothing a plan needs.
  const trackingProps = createTrackingProps(
    assign(
      {
        entity: 'content',
        trigger: 'click',
        action: 'click',
        data: {
          id,
          type: contentType,
          title,
          ...(position && { position }),
        },
      },
      dataElb,
    ),
    'CarouselItem',
  );

  return (
    <div
      {...trackingProps}
      className="flex-shrink-0 w-64 cursor-pointer group px-2 py-2"
      onClick={onClick}
    >
      <div className="transition-transform group-hover:scale-105">
        <Image type={type} alt={alt} title={title} className="mb-3" />
        <Text
          variant="ui"
          tone="fg"
          className="transition-colors group-hover:text-link"
        >
          {t(title)}
        </Text>
      </div>
    </div>
  );
};
