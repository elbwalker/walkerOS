import { useState } from 'react';
import { Badge } from '../../../../shared/atoms/Badge';
import { Heading } from '../../../../shared/atoms/Heading';
import { Text } from '../../../../shared/atoms/Text';
import { useText } from '../../../../shared/language';
import { FilterChips, toggle } from '../../../../shared/molecules/FilterChips';
import { shown } from '../../../../shared/shown';
import { teamFilter, templates } from '../../data';

/**
 * Six templates under one Team filter, whose picks combine with OR. The
 * templates are untagged content; the chips send `filter apply`. A filtered
 * card stays mounted, hidden, so a tag a presenter adds fires once per load.
 */
export const TemplateGallery = () => {
  const t = useText();
  const [picks, setPicks] = useState<readonly string[]>([]);

  return (
    <section className="mx-auto max-w-(--container) px-(--gutter) py-(--section-y)">
      <Heading level={2} variant="title-plan">
        {t('Start from a template')}
      </Heading>
      <div className="mt-6">
        <FilterChips
          {...teamFilter}
          selected={picks}
          onToggle={(value) => setPicks((current) => toggle(current, value))}
        />
      </div>
      <ul className="mt-8 grid gap-(--space-5) sm:grid-cols-2 lg:grid-cols-3">
        {templates.map((template) => (
          <li
            key={template.name}
            hidden={picks.length > 0 && !picks.includes(template.team)}
            className="flex flex-col rounded-lg border border-border bg-surface p-4"
          >
            <Heading level={3} variant="title-card">
              {t(template.name)}
            </Heading>
            <Text variant="small" className="mt-1">
              {t(template.text)}
            </Text>
            <div className="mt-3">
              <Badge>{t(shown(template.team))}</Badge>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
};
