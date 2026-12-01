import { StrictMode, useEffect, useState, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ConsentBanner } from '../shared/consent';
import {
  elbAtApplyFrom,
  type DemoControls,
  type DemoPageProps,
} from '../shared/controls';
import { LanguageProvider, type Language } from '../shared/language';
import { StatusMessage } from '../shared/molecules/StatusMessage';
import {
  authFromSearch,
  personaFromSearch,
  searchForPersona,
  searchWithoutAuth,
  type PersonaAuth,
  type PersonaKey,
} from '../shared/personas';
import { currentElb, installElbQueue, loadWalkerJs } from './walkerjs';

/** Opens the page again with a new search; a persona switch is a reload. */
export type Navigate = (search: string) => void;

const reload: Navigate = (search) => {
  window.location.search = search;
};

// One getter for the consent banner and ViewSource: both send through
// whatever `window.elb` is when they send, the queue first, walker.js's push
// after.
const pageElb = () => currentElb(window);
const elbAtApply = elbAtApplyFrom(pageElb);

interface DemoRootProps {
  Page: ComponentType<DemoPageProps>;
  persona: PersonaKey;
  auth?: PersonaAuth;
  navigate: Navigate;
}

/**
 * Takes the `auth=` of a persona switch from the address before the first
 * render, so only this load logs in or signs up, never a reload or a copied
 * link. Where the address cannot change, the event still sends and a reload
 * sends it again.
 */
function takeAuth(win: Window): PersonaAuth | undefined {
  const { pathname, search, hash } = win.location;
  const auth = authFromSearch(search);
  const kept = searchWithoutAuth(search);
  if (kept !== search) {
    try {
      win.history.replaceState(win.history.state, '', pathname + kept + hash);
    } catch {
      // The address keeps `auth=`; this load is still right.
    }
  }
  return auth;
}

function DemoRoot({ Page, persona, auth, navigate }: DemoRootProps) {
  const [language, setLanguage] = useState<Language>('en');
  const [walkerFailed, setWalkerFailed] = useState(false);

  // After the first commit, so `data-elbuser` and the tagged elements are in
  // the DOM when walker.js runs.
  useEffect(() => {
    loadWalkerJs(document, () => setWalkerFailed(true));
  }, []);

  const controls: DemoControls = {
    persona,
    auth,
    onPersonaSwitch: (key) =>
      navigate(searchForPersona(window.location.search, key)),
    language,
    onLanguageToggle: setLanguage,
    elb: elbAtApply,
  };

  // The consent banner sits beside the page, never inside it, as a CMP script
  // sits beside a real site; it shares the page's language.
  return (
    <LanguageProvider language={language}>
      {walkerFailed && (
        <StatusMessage
          tone="danger"
          role="alert"
          className="justify-center border-b border-border bg-surface px-(--gutter) py-2"
        >
          walkerOS didn't load: this page sends no events.
        </StatusMessage>
      )}
      <Page controls={controls} />
      <ConsentBanner getElb={pageElb} persist />
    </LanguageProvider>
  );
}

/**
 * Runs a demo page on the demo site: queues elb calls until walker.js runs,
 * takes the persona from `?user=` and the login or signup from `auth=`, keeps
 * the language in state and loads walker.js after the first render. Returns
 * the React root, so a test can end one page life before the next.
 */
export function bootDemo(
  Page: ComponentType<DemoPageProps>,
  rootElement: HTMLElement,
  navigate: Navigate = reload,
): Root {
  installElbQueue(window);
  const auth = takeAuth(window);
  const root = createRoot(rootElement);
  root.render(
    <StrictMode>
      <DemoRoot
        Page={Page}
        persona={personaFromSearch(window.location.search)}
        auth={auth}
        navigate={navigate}
      />
    </StrictMode>,
  );
  return root;
}

/** The page's `#root`; an entry without one is a build mistake. */
export function pageRoot(doc: Document): HTMLElement {
  const element = doc.getElementById('root');
  if (!element) throw new Error('The demo page has no #root element.');
  return element;
}
