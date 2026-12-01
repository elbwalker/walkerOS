import { assign } from '@walkeros/core';
import { Badge } from '../../../../shared/atoms/Badge';
import { Button } from '../../../../shared/atoms/Button';
import { Heading } from '../../../../shared/atoms/Heading';
import { Price } from '../../../../shared/atoms/Price';
import { useText } from '../../../../shared/language';
import { ProductImage } from '../../atoms/ProductImage';
import { shopCurrency, type Product } from '../../data';
import { propertyProps } from '../../tagging';
import { createTrackingProps, type DataElb } from '../../../../shared/tagger';

export interface ProductCardProps {
  product: Product;
  /** The card's place in its list, counted from 1. */
  position?: number;
  onAddToCart?: () => void;
  dataElb?: DataElb;
}

export const ProductCard = ({
  product,
  position,
  onAddToCart,
  dataElb,
}: ProductCardProps) => {
  const { name, price, id, flag, imageAlt } = product;
  const t = useText();
  // The card carries what no visible element shows: the id, its place and
  // the one piece "Add to cart" adds. `impression`: seen once per page load.
  const trackingProps = createTrackingProps(
    assign(
      {
        entity: 'product',
        trigger: 'impression',
        action: 'visible',
        data: { id, quantity: 1, ...(position ? { position } : {}) },
      },
      dataElb,
    ),
  );

  return (
    <div
      {...trackingProps}
      className="flex flex-col rounded-lg border border-border bg-surface p-2"
    >
      <div
        {...createTrackingProps({ action: 'click' })}
        className="cursor-pointer"
      >
        <ProductImage name={name} alt={imageAlt} />
        <Heading
          level={3}
          variant="title-item"
          className="mt-4 flex flex-wrap items-center gap-2"
          {...propertyProps('product', { name })}
        >
          {t(name)}
          {flag && (
            <Badge {...propertyProps('product', { flag: flag.value })}>
              {t(flag.label)}
            </Badge>
          )}
        </Heading>
        <Price
          amount={price}
          variant="body-lg"
          className="mt-1 font-semibold"
          {...propertyProps('product', { price, currency: shopCurrency })}
        />
      </div>
      <Button
        variant="secondary"
        className="mt-4 w-full"
        onClick={onAddToCart}
        {...createTrackingProps({
          trigger: 'click',
          action: 'add',
          context: { shopping: 'cart' },
        })}
      >
        {t('Add to cart')}
      </Button>
    </div>
  );
};
