import { fireEvent, render, within } from '@testing-library/react';
import type { PersonaAuth, PersonaKey } from '../../personas';
import { UserSwitch } from './UserSwitch';

const noop = () => {};

test('Anonymous tags no user', () => {
  const { container } = render(
    <UserSwitch persona="anonymous" onSwitch={noop} />,
  );
  expect(container.querySelector('[data-elbuser]')).toBeNull();
});

const tagged: Array<[PersonaKey, string]> = [
  ['lisa', 'id:lisa-loyal;email:lisa@example.com;segment:vip'],
  ['sam', 'id:sam-sales;email:sam@example.com'],
  ['nina', 'id:nina-new;email:nina@example.com'],
];

test.each(tagged)('%s tags their user', (persona, user) => {
  const { container } = render(
    <UserSwitch persona={persona} onSwitch={noop} />,
  );
  const elements = container.querySelectorAll('[data-elbuser]');
  expect(elements).toHaveLength(1);
  expect(elements[0].getAttribute('data-elbuser')).toBe(user);
});

// On the one load after a switch, the user root sends the login or signup.
test.each<{ auth?: PersonaAuth; tags: string[] }>([
  { tags: [] },
  {
    auth: 'login',
    tags: [
      'data-elb-user=method:password',
      'data-elb=user',
      'data-elbaction=load:login',
    ],
  },
  {
    auth: 'signup',
    tags: [
      'data-elb-user=method:password',
      'data-elb=user',
      'data-elbaction=load:signup',
    ],
  },
])('with auth $auth the user root carries $tags', ({ auth, tags }) => {
  const { container } = render(
    <UserSwitch persona="lisa" auth={auth} onSwitch={noop} />,
  );
  const root = container.querySelector('[data-elbuser]');
  expect(
    root
      ?.getAttributeNames()
      .filter((name) => name.startsWith('data-elb') && name !== 'data-elbuser')
      .map((name) => `${name}=${root.getAttribute(name)}`)
      .sort(),
  ).toEqual(tags);
});

test('opens a menu of the personas in "Log in as" and "Sign up as", the current one checked', () => {
  const { getByRole, getAllByRole } = render(
    <UserSwitch persona="lisa" onSwitch={noop} />,
  );
  const button = getByRole('button', { name: 'Demo user: Lisa Loyal' });
  expect(button.getAttribute('aria-expanded')).toBe('false');

  fireEvent.click(button);

  expect(button.getAttribute('aria-expanded')).toBe('true');
  expect(
    getAllByRole('menuitemradio').map((item) => [
      item.textContent,
      item.getAttribute('aria-checked'),
    ]),
  ).toEqual([
    ['Anonymous', 'false'],
    ['Lisa Loyal', 'true'],
    ['Sam Sales', 'false'],
    ['Nina New', 'false'],
  ]);
  const inGroup = (name: string) =>
    within(getByRole('group', { name }))
      .getAllByRole('menuitemradio')
      .map((item) => item.textContent);
  expect(inGroup('Log in as')).toEqual(['Lisa Loyal', 'Sam Sales']);
  expect(inGroup('Sign up as')).toEqual(['Nina New']);
});

test('a choice calls back with its key and closes the menu', () => {
  const onSwitch = jest.fn();
  const { getByRole, queryByRole } = render(
    <UserSwitch persona="anonymous" onSwitch={onSwitch} />,
  );
  fireEvent.click(getByRole('button', { name: 'Demo user: Anonymous' }));

  fireEvent.click(getByRole('menuitemradio', { name: 'Sam Sales' }));

  expect(onSwitch).toHaveBeenCalledWith('sam');
  expect(queryByRole('menu')).toBeNull();
});

test('Escape closes the menu and returns to the button', () => {
  const onSwitch = jest.fn();
  const { getByRole, queryByRole } = render(
    <UserSwitch persona="anonymous" onSwitch={onSwitch} />,
  );
  const button = getByRole('button', { name: 'Demo user: Anonymous' });
  fireEvent.click(button);

  fireEvent.keyDown(getByRole('menu'), { key: 'Escape' });

  expect(queryByRole('menu')).toBeNull();
  expect(button.ownerDocument.activeElement).toBe(button);
  expect(onSwitch).not.toHaveBeenCalled();
});
