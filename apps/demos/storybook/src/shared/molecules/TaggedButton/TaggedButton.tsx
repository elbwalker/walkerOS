import { assign } from '@walkeros/core';
import { Button } from '../../atoms/Button';
import { Link } from '../../atoms/Link';
import { useText } from '../../language';
import { createTrackingProps, type DataElb } from '../../tagger';

export interface TaggedButtonProps {
  label: string;
  primary?: boolean;
  disabled?: boolean;
  /** An in-page anchor, such as `#watch`: the button is then a link to it. */
  href?: string;
  onClick?: () => void;
  dataElb?: DataElb;
}

export const TaggedButton = ({
  label,
  primary = false,
  disabled,
  href,
  onClick,
  dataElb,
}: TaggedButtonProps) => {
  const t = useText();
  const trackingProps = createTrackingProps(
    assign({ data: { cta: label } }, dataElb),
    'TaggedButton',
  );
  const variant = primary ? 'primary' : 'secondary';

  return (
    <span {...trackingProps}>
      {href ? (
        <Link
          variant={variant}
          href={href}
          onClick={onClick}
          {...createTrackingProps(undefined, 'Button')}
        >
          {t(label)}
        </Link>
      ) : (
        <Button
          variant={variant}
          disabled={disabled}
          onClick={onClick}
          {...createTrackingProps(undefined, 'Button')}
        >
          {t(label)}
        </Button>
      )}
    </span>
  );
};
