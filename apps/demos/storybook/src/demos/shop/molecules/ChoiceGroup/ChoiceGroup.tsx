import { Text } from '../../../../shared/atoms/Text';
import { useText } from '../../../../shared/language';
import type { Choice } from '../../data';

export interface ChoiceGroupProps {
  legend: string;
  /** The radios' form name. */
  name: string;
  options: Choice[];
  /** The checkout step a pick sends: `checkout shipping` or `checkout payment`. */
  action: 'shipping' | 'payment';
  /** The group's own `checkout` properties, such as `step:2;value:249;currency:EUR`. */
  scope: string;
}

const methodKeys = {
  shipping: 'shippingMethod',
  payment: 'paymentMethod',
} satisfies Record<ChoiceGroupProps['action'], string>;

/**
 * A required choice of cards, such as delivery or payment, with none picked
 * at first. The fieldset is its own `checkout` entity, so the picked method
 * never lands on `checkout start`. The click action sits on the radio
 * itself: a click on its card's label clicks the radio too, and an action
 * there would send the pick twice. Arrow keys change the pick and click the
 * radio, so the keyboard sends the same event.
 */
export const ChoiceGroup = ({
  legend,
  name,
  options,
  action,
  scope,
}: ChoiceGroupProps) => {
  const t = useText();
  return (
    <fieldset data-elb="checkout" data-elb-checkout={scope}>
      <legend className="text-title-item text-fg">{t(legend)}</legend>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        {options.map(({ value, label, hint }) => (
          <label
            key={value}
            className="flex cursor-pointer items-start gap-3 rounded-md border border-border-strong bg-surface p-4 has-[:checked]:border-primary"
          >
            <input
              type="radio"
              name={name}
              value={value}
              required
              data-elbaction={`click:${action}`}
              data-elb-checkout={`${methodKeys[action]}:${value}`}
              className="mt-1"
            />
            <span>
              <Text as="span" variant="ui" tone="fg" className="block">
                {t(label)}
              </Text>
              {hint && (
                <Text as="span" variant="small" className="block font-normal">
                  {t(hint)}
                </Text>
              )}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
};
