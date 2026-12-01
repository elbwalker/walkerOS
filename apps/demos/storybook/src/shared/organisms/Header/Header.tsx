import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { buttonVariants } from '../../atoms/Button';
import { Icon } from '../../atoms/Icon';
import { useText } from '../../language';
import { NavLinks, type NavLink } from '../../molecules/NavLinks';
import { SearchForm } from '../../molecules/SearchForm';

export interface HeaderProps {
  brand?: ReactNode;
  /** Anchors of the one-pager's sections, `#section`. */
  links: NavLink[];
  /** The demo controls: LanguageToggle and UserSwitch. */
  controls: ReactNode;
  /** A demo's own items, such as Shop's cart. */
  extras?: ReactNode;
}

/**
 * The site header: brand, section links, the demo controls, the search toggle
 * and the demo's own items. The magnifier opens the search row under the
 * header, inside it, so the header keeps one row at any width; Escape in the
 * row closes it and returns to the magnifier.
 */
export const Header = ({ brand, links, controls, extras }: HeaderProps) => {
  const t = useText();
  const [searchOpen, setSearchOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const searchId = useId();

  const closeOnEscape = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape') return;
    setSearchOpen(false);
    toggleRef.current?.focus();
  };

  return (
    <header className="border-b border-border bg-bg">
      <div className="mx-auto flex min-h-(--header-h) max-w-(--container) flex-wrap items-center justify-between gap-4 px-(--gutter)">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
          {brand}
          <nav aria-label={t('Top')}>
            <NavLinks links={links} />
          </nav>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {controls}
          <button
            ref={toggleRef}
            type="button"
            aria-label={t('Search')}
            aria-expanded={searchOpen}
            aria-controls={searchOpen ? searchId : undefined}
            onClick={() => setSearchOpen((open) => !open)}
            className={buttonVariants.icon}
          >
            <Icon name="search" className="size-6" />
          </button>
          {extras}
        </div>
      </div>
      {searchOpen && (
        <div onKeyDown={closeOnEscape} className="border-t border-border bg-bg">
          <div className="mx-auto max-w-(--container) px-(--gutter) py-3">
            <SearchForm id={searchId} />
          </div>
        </div>
      )}
    </header>
  );
};
