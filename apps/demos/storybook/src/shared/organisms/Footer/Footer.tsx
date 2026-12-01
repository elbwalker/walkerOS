import { useId, useState, type FormEvent } from 'react';
import { Button } from '../../atoms/Button';
import { Heading } from '../../atoms/Heading';
import { Input } from '../../atoms/Input';
import { Link } from '../../atoms/Link';
import { Text } from '../../atoms/Text';
import { useText } from '../../language';
import { SocialLinks } from '../../molecules/SocialLinks';
import { StatusMessage } from '../../molecules/StatusMessage';
import { createTrackingProps } from '../../tagger';

export interface FooterLink {
  label: string;
  href: string;
}

export interface FooterProps {
  links: FooterLink[];
  copyright: string;
}

/**
 * The newsletter form names itself and tags none of its values: the address
 * is personal data, which an event's data never holds. The field is required
 * and typed as email, so the browser stops an empty or malformed address
 * before any submit.
 */
const Newsletter = () => {
  const t = useText();
  const fieldId = useId();
  const [subscribed, setSubscribed] = useState(false);

  // The demo has no backend: a submit clears the field and says so.
  const subscribe = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.currentTarget.reset();
    setSubscribed(true);
  };

  return (
    <form
      onSubmit={subscribe}
      {...createTrackingProps({
        entity: 'form',
        action: 'submit',
        data: { id: 'newsletter', name: 'newsletter' },
      })}
      className="mx-auto max-w-md"
    >
      <Heading level={2} variant="title-item" className="text-center">
        {t('Get the newsletter')}
      </Heading>
      <div className="mt-4 flex gap-2">
        <label htmlFor={fieldId} className="sr-only">
          {t('Email address')}
        </label>
        <Input
          id={fieldId}
          type="email"
          name="email"
          autoComplete="email"
          placeholder={t('Email address')}
          required
        />
        <Button variant="primary" type="submit">
          {t('Subscribe')}
        </Button>
      </div>
      {subscribed && (
        <StatusMessage tone="success" role="status" className="mt-3">
          {t("Thanks, you're subscribed.")}
        </StatusMessage>
      )}
    </form>
  );
};

export const Footer = ({ links, copyright }: FooterProps) => {
  const t = useText();
  return (
    // `scroll:read`: sent once, when the footer has scrolled in, so the reader
    // reached the end. No entity, so walkerOS sends it as a page event.
    <footer
      {...createTrackingProps({ trigger: 'scroll', action: 'read' })}
      className="border-t border-border bg-bg"
    >
      <div className="mx-auto max-w-(--container) px-(--gutter) py-(--section-y)">
        <Newsletter />
        <nav
          aria-label={t('Footer')}
          className="mt-12 flex flex-wrap justify-center gap-x-12 gap-y-4"
        >
          {links.map((link) => (
            <Link key={link.label} href={link.href} className="text-ui">
              {t(link.label)}
            </Link>
          ))}
        </nav>
        <SocialLinks className="mt-10" />
        <Text
          variant="small"
          tone="fg-3"
          className="mt-10 text-center font-normal"
        >
          {t(copyright)}
        </Text>
      </div>
    </footer>
  );
};
