import { Text } from '../../atoms/Text';
import { useText } from '../../language';
import { createTrackingProps, tagger } from '../../tagger';

export interface FilterChipsOption<T extends string> {
  value: T;
  label: string;
}

export interface FilterChipsProps<T extends string> {
  /** Names the group, such as "Price". */
  label: string;
  /** What the filter works on, the `type` every pick sends. */
  type: string;
  options: readonly FilterChipsOption<T>[];
  selected: readonly T[];
  onToggle: (value: T) => void;
}

/** The selection with `value` added, or removed when it was in. */
export const toggle = <T extends string>(
  selected: readonly T[],
  value: T,
): T[] =>
  selected.includes(value)
    ? selected.filter((item) => item !== value)
    : [...selected, value];

/**
 * A filter as a row of chips, each a checkbox; any number can be picked. The
 * group is the `filter` entity with its `type`, and a click on a checkbox
 * sends `filter apply` with the `option` it toggles, on and off. The click
 * action sits on the checkbox itself: a click on its chip's label clicks the
 * checkbox too, and an action there would send the pick twice.
 */
export function FilterChips<T extends string>({
  label,
  type,
  options,
  selected,
  onToggle,
}: FilterChipsProps<T>) {
  const t = useText();
  return (
    <fieldset {...createTrackingProps({ entity: 'filter', data: { type } })}>
      <legend className="text-label text-fg-2">{t(label)}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map(({ value, label: optionLabel }) => (
          <label
            key={value}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-border-strong bg-surface px-3 py-1.5 has-[:checked]:border-primary"
          >
            <input
              type="checkbox"
              value={value}
              checked={selected.includes(value)}
              onChange={() => onToggle(value)}
              {...tagger('filter')
                .data({ option: value })
                .action('click', 'apply')
                .get()}
            />
            <Text as="span" variant="ui" tone="fg">
              {t(optionLabel)}
            </Text>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
