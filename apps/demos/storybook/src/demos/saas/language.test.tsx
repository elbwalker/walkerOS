import { render } from '@testing-library/react';
import { testControls } from '../__fixtures__/controls';
import { elbAttributes } from '../__fixtures__/elbAttributes';
import { taggedElements } from '../__fixtures__/taggedElements';
import { elbish } from '../../shared/language';
import { defaultPlan } from './data';
import { SaasPage } from './pages/SaasPage';

// Lisa Loyal, so the company account's tag is there too.
const page = (language: 'en' | 'elbish') => (
  <SaasPage controls={testControls({ persona: 'lisa', language })} />
);

test('the language changes no tag but the language global', () => {
  const english = elbAttributes(page('en'));
  const elbishTags = elbAttributes(page('elbish'));

  expect(english).toContain('data-elbglobals=language:en');
  expect(elbishTags).toContain('data-elbglobals=language:elbish');
  expect(elbishTags).toEqual(
    english
      .map((pair) =>
        pair === 'data-elbglobals=language:en'
          ? 'data-elbglobals=language:elbish'
          : pair,
      )
      .sort(),
  );
});

test('a plan name shows in Elbish while its tag stays English', () => {
  const { container } = render(page('elbish'));
  const plan = container.querySelector('#trial [data-elb="plan"]');

  expect(plan?.getAttribute('data-elb-plan')).toContain(
    `name:${defaultPlan.name}`,
  );
  expect(plan?.textContent).toContain(elbish(defaultPlan.name));
});

// The site switches the language without a reload, and walker.js keeps the
// triggers it registered on the tagged elements: a toggle must not remount
// them.
test('a language toggle keeps every tagged element', () => {
  const { container, rerender } = render(page('en'));
  const before = taggedElements(container);
  expect(before.length).toBeGreaterThan(0);

  rerender(page('elbish'));
  const after = taggedElements(container);

  expect(after).toHaveLength(before.length);
  after.forEach((element, index) => expect(element).toBe(before[index]));
});
