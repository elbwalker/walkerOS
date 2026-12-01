import { assign } from '@walkeros/core';
import { Heading } from '../../../../shared/atoms/Heading';
import { Link } from '../../../../shared/atoms/Link';
import { useText } from '../../../../shared/language';
import { createTrackingProps, type DataElb } from '../../../../shared/tagger';
import { CartLineItem } from '../../molecules/CartLineItem';
import { SummaryRow } from '../../molecules/SummaryRow';
import {
  cartItems,
  cartSummary,
  type CartItem,
  type SummaryLine,
} from '../../data';

export interface CartProps {
  items?: CartItem[];
  summary?: SummaryLine[];
  onRemove?: (item: CartItem) => void;
  dataElb?: DataElb;
}

/**
 * The shopping cart, reached from the header's cart link: its lines (each a
 * product, so they arrive nested on `cart view`), the subtotal and the way to
 * the checkout. `impression`: viewed once per page load.
 */
export const Cart = ({
  items = cartItems,
  summary = cartSummary,
  onRemove,
  dataElb,
}: CartProps) => {
  const t = useText();
  const trackingProps = createTrackingProps(
    assign({ context: { shopping: 'cart' } }, dataElb),
  );

  return (
    <section
      {...trackingProps}
      className="mx-auto max-w-(--container) px-(--gutter) py-(--section-y)"
    >
      <Heading level={2} variant="heading-md">
        {t('Shopping cart')}
      </Heading>
      <div
        {...createTrackingProps({
          entity: 'cart',
          trigger: 'impression',
          action: 'view',
        })}
        className="mt-8 rounded-lg border border-border bg-surface"
      >
        <ul className="divide-y divide-border">
          {items.map((item) => (
            <CartLineItem
              key={item.id}
              item={item}
              onRemove={onRemove && (() => onRemove(item))}
            />
          ))}
        </ul>
        <dl className="space-y-6 border-t border-border px-4 py-6 sm:px-6">
          {summary.map((line) => (
            <SummaryRow key={line.label} entity="cart" line={line} />
          ))}
        </dl>
        <div className="border-t border-border px-4 py-6 text-right sm:px-6">
          <Link href="#checkout" variant="primary">
            {t('Go to checkout')} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </section>
  );
};
