import { PhotoPlaceholder } from '@walkeros/explorer/design/components';
import { useText } from '../../language';
import { createTrackingProps, type DataElb } from '../../tagger';

export interface ImageProps {
  type: 'thumbnail' | 'banner' | 'postcard';
  alt?: string;
  title?: string;
  className?: string;
  dataElb?: DataElb;
}

const typeClasses = {
  thumbnail: 'aspect-video rounded-lg',
  banner: 'aspect-[16/6] rounded-xl',
  postcard: 'aspect-[16/20] rounded-xl',
};

export const Image = ({
  type,
  alt,
  title,
  className = '',
  dataElb,
}: ImageProps) => {
  // No generic properties: they would land on every entity around an image
  // and make its data depend on where the visitor clicked.
  const trackingProps = createTrackingProps(dataElb, 'Image');
  // The tag keeps the English title and alt; only the shown name translates.
  const t = useText();
  const label = alt || title;

  // Offline: a striped placeholder stands in for the photo.
  return (
    <div
      {...trackingProps}
      {...(label ? { role: 'img', 'aria-label': t(label) } : {})}
      className={`${typeClasses[type]} flex overflow-hidden ${className}`}
    >
      <PhotoPlaceholder className="flex-1" />
    </div>
  );
};
