import { useState } from 'react';
import { Badge } from '../../../../shared/atoms/Badge';
import { Heading } from '../../../../shared/atoms/Heading';
import { Text } from '../../../../shared/atoms/Text';
import { useText } from '../../../../shared/language';
import { FilterChips, toggle } from '../../../../shared/molecules/FilterChips';
import { industryFilter, stories } from '../../data';

/**
 * Six customer stories under one Industry filter, whose picks combine with OR.
 * The stories are untagged content; the chips send `filter apply`. A filtered
 * card stays mounted, hidden, so a tag a presenter adds fires once per load.
 */
export const CustomerStories = () => {
  const t = useText();
  const [picks, setPicks] = useState<readonly string[]>([]);

  return (
    <section className="mx-auto max-w-(--container) px-(--gutter) py-(--section-y)">
      <Heading level={2} variant="title-plan">
        {t('Customer stories')}
      </Heading>
      <div className="mt-6">
        <FilterChips
          {...industryFilter}
          selected={picks}
          onToggle={(value) => setPicks((current) => toggle(current, value))}
        />
      </div>
      <ul className="mt-8 grid gap-(--space-5) sm:grid-cols-2 lg:grid-cols-3">
        {stories.map((story) => (
          <li
            key={story.title}
            hidden={picks.length > 0 && !picks.includes(story.industry)}
            className="flex flex-col rounded-lg border border-border bg-surface p-4"
          >
            <Text variant="small">{t(story.company)}</Text>
            <Heading level={3} variant="title-card" className="mt-1">
              {t(story.title)}
            </Heading>
            <div className="mt-3">
              <Badge>{t(story.industry)}</Badge>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
};
