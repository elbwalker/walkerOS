import { useState, type ReactElement, type ReactNode } from 'react';
import { assign } from '@walkeros/core';
import { Button } from '../../../../shared/atoms/Button';
import { Heading } from '../../../../shared/atoms/Heading';
import { useText } from '../../../../shared/language';
import { FilterChips, toggle } from '../../../../shared/molecules/FilterChips';
import { ProductCard } from '../../molecules/ProductCard';
import { priceOptions, recommendations, type Product } from '../../data';
import {
  createTrackingProps,
  propertyProps,
  type DataElb,
} from '../../../../shared/tagger';

export interface RecommendationsProps {
  title?: string;
  products?: Product[];
  /** Shows the "Add product" button, which appends a product to the grid. */
  onAddProduct?: () => void;
  onAddToCart?: (product: Product) => void;
  dataElb?: DataElb;
  /** Wraps each product card, the entity box (for a source view). */
  wrapProduct?: (card: ReactElement) => ReactNode;
}

export const Recommendations = ({
  title = 'Recommendations',
  products = recommendations,
  onAddProduct,
  onAddToCart,
  dataElb,
  wrapProduct,
}: RecommendationsProps) => {
  const t = useText();
  const [prices, setPrices] = useState<readonly string[]>([]);
  const filteredOut = ({ price }: Product) =>
    prices.includes('under 100') && price >= 100;
  const trackingProps = createTrackingProps(
    assign({ context: { module: 'recommendations' } }, dataElb),
  );

  return (
    <section
      {...trackingProps}
      className="mx-auto max-w-(--container) px-(--gutter) py-(--section-y)"
    >
      <Heading level={2} variant="title-plan">
        {t(title)}
      </Heading>
      <div className="mt-6">
        <FilterChips
          label="Price"
          type="price"
          options={priceOptions}
          selected={prices}
          onToggle={(value) => setPrices((current) => toggle(current, value))}
        />
      </div>
      {/* data-elbobserve has no tagger method: it makes the walker register
          cards appended later. The list's name, the English title, is a
          property of every card in it. */}
      <div
        data-elbobserve=""
        {...createTrackingProps({ context: { shopping: 'inspo' } })}
        {...propertyProps('product', { list: title })}
        className="mt-8 grid grid-cols-1 gap-x-(--space-5) gap-y-12 sm:grid-cols-2 lg:grid-cols-4"
      >
        {products.map((product, index) => {
          const card = (
            <ProductCard
              product={product}
              position={index + 1}
              onAddToCart={onAddToCart && (() => onAddToCart(product))}
            />
          );
          // A filtered card stays mounted, so walker.js never registers it
          // again and its impression fires once; the one-column grid cell
          // lets the card fill it as before.
          return (
            <div
              key={product.id}
              hidden={filteredOut(product)}
              className="grid grid-cols-1"
            >
              {wrapProduct ? wrapProduct(card) : card}
            </div>
          );
        })}
      </div>
      {onAddProduct && (
        <div className="mt-8">
          <Button variant="secondary" onClick={onAddProduct}>
            {t('Add product')}
          </Button>
        </div>
      )}
    </section>
  );
};
