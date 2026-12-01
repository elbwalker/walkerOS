import { Dropdown } from '../Dropdown';
import {
  personaFor,
  personas,
  userAttribute,
  type PersonaAuth,
  type PersonaKey,
} from '../../personas';
import { createTrackingProps } from '../../tagger';

export interface UserSwitchProps {
  persona: PersonaKey;
  /** Set on the one load after a switch: the root sends the login or signup. */
  auth?: PersonaAuth;
  onSwitch: (key: PersonaKey) => void;
}

// Never translated, like the names, so the way back always reads.
const groups: Record<PersonaAuth, string> = {
  login: 'Log in as',
  signup: 'Sign up as',
};

const options = personas.map(({ key, label, auth }) => ({
  value: key,
  label,
  group: auth && groups[auth],
}));

/**
 * Picks the demo user. Its root tags the persona's user (`data-elbuser`), so
 * the browser source sets it before the page view; Anonymous tags none. On
 * the load after a switch it also carries a `load` tag, so that page load
 * sends `user login` or `user signup`, as a real site does after a login.
 */
export const UserSwitch = ({ persona, auth, onSwitch }: UserSwitchProps) => {
  const { user } = personaFor(persona);

  return (
    <div
      {...(user ? { 'data-elbuser': userAttribute(user) } : {})}
      {...(user && auth
        ? createTrackingProps({
            entity: 'user',
            trigger: 'load',
            action: auth,
            data: { method: 'password' },
          })
        : {})}
    >
      <Dropdown
        value={persona}
        options={options}
        onChange={onSwitch}
        label="Demo user"
        icon="profile"
      />
    </div>
  );
};
