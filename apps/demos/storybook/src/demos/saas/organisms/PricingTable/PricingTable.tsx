import { Badge } from '../../../../shared/atoms/Badge';
import { Heading } from '../../../../shared/atoms/Heading';
import { Link } from '../../../../shared/atoms/Link';
import { formatPrice } from '../../../../shared/atoms/Price';
import { Text } from '../../../../shared/atoms/Text';
import { useText } from '../../../../shared/language';
import { plans, type Plan } from '../../data';

export interface PricingTableProps {
  /** Called on "Start free trial", which also scrolls to the trial form. */
  onSelect?: (plan: Plan) => void;
}

/**
 * The three plans side by side, untagged: a comparison, not a list to
 * browse. "Start free trial" picks a plan for the trial form and Billing;
 * the plan rides `trial start` and `subscription start` as their nested plan.
 */
export const PricingTable = ({ onSelect }: PricingTableProps) => {
  const t = useText();

  return (
    <section className="mx-auto max-w-(--container) px-(--gutter) py-(--section-y)">
      <Heading level={2} variant="title-plan">
        {t('Pricing')}
      </Heading>
      <ul className="mt-8 grid gap-(--space-5) md:grid-cols-3">
        {plans.map((plan) => (
          <li
            key={plan.id}
            className={`flex flex-col rounded-lg border bg-surface p-6 ${plan.popular ? 'border-primary' : 'border-border'}`}
          >
            <div className="flex items-center justify-between gap-2">
              <Heading level={3} variant="title-card">
                {t(plan.name)}
              </Heading>
              {plan.popular && <Badge>{t('Most popular')}</Badge>}
            </div>
            <Text variant="ui" tone="fg" className="mt-4 font-semibold">
              {formatPrice(plan.price)} {t('per month, plus VAT')}
            </Text>
            <Text variant="small" className="mt-1">
              {t(plan.users)}
            </Text>
            <Link
              variant={plan.popular ? 'primary' : 'secondary'}
              href="#trial"
              onClick={() => onSelect?.(plan)}
              className="mt-6 w-full"
            >
              {t('Start free trial')}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};
