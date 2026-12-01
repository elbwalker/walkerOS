import { useId, type FormEvent } from 'react';
import { Button } from '../../atoms/Button';
import { Input } from '../../atoms/Input';
import { useText } from '../../language';
import { createTrackingProps, tagger } from '../../tagger';

export interface SearchFormProps {
  /** The id the header's toggle names in `aria-controls`. */
  id: string;
}

// The demo has no results page: a search stays on the page and keeps its term.
const stay = (event: FormEvent<HTMLFormElement>) => event.preventDefault();

/**
 * The site search row. The field is required, so an empty search never sends,
 * and only the typed term is tagged (`#value`, read at submit). It takes the
 * focus when it opens.
 */
export const SearchForm = ({ id }: SearchFormProps) => {
  const t = useText();
  const fieldId = useId();
  return (
    <form
      id={id}
      role="search"
      onSubmit={stay}
      {...createTrackingProps({ entity: 'search', action: 'submit' })}
      className="flex gap-2"
    >
      <label htmlFor={fieldId} className="sr-only">
        {t('Search')}
      </label>
      <Input
        id={fieldId}
        type="search"
        name="search"
        placeholder={t('Search')}
        required
        autoFocus
        {...tagger('search').data({ term: '#value' }).get()}
      />
      <Button variant="secondary" type="submit">
        {t('Search')}
      </Button>
    </form>
  );
};
