import { Heading } from '../../../../shared/atoms/Heading';
import { Text } from '../../../../shared/atoms/Text';
import { useText } from '../../../../shared/language';
import { StatusMessage } from '../../../../shared/molecules/StatusMessage';
import { shown } from '../../../../shared/shown';
import { createTrackingProps } from '../../../../shared/tagger';
import type { Account } from '../../data';

export interface CompanyAccountProps {
  /** The visitor's company account; none for a visitor without one. */
  account?: Account;
  /** Set on the load after "Sign up as": this load opened the account. */
  opened?: boolean;
}

/**
 * The company account. On the load that opened it, the welcome notice is the
 * `account` with its five keys and a `load` tag: it sends `account create`
 * once, and a reload, which drops `auth=`, never again. Who the account
 * belongs to rides on the page root, never here.
 */
export const CompanyAccount = ({ account, opened }: CompanyAccountProps) => {
  const t = useText();

  return (
    <section className="mx-auto max-w-(--container) px-(--gutter) py-(--section-y)">
      <div className="mx-auto max-w-2xl">
        <Heading level={2} variant="title-plan">
          {t('Company account')}
        </Heading>
        {!account ? (
          <Text className="mt-4">
            {t('Sign up through the user menu to open a company account.')}
          </Text>
        ) : opened ? (
          <StatusMessage
            tone="success"
            role="status"
            className="mt-4"
            {...createTrackingProps({
              entity: 'account',
              trigger: 'load',
              action: 'create',
              data: { ...account },
            })}
          >
            {t('Welcome. Your company account is open:')} {t(account.name)},{' '}
            {t(account.industry)}, {account.employees} {t('people, plan')}{' '}
            {t(shown(account.plan))}. {t('Account id')} {account.id}
          </StatusMessage>
        ) : (
          <Text className="mt-4">
            {t('Your company account:')} {t(account.name)}. {t('Account id')}{' '}
            {account.id}
          </Text>
        )}
      </div>
    </section>
  );
};
