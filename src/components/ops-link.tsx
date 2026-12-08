import { Link as RouterLink } from 'react-router-dom';
import type { LinkProps } from 'react-router-dom';
import { useMahar } from '@/stores/mahar';
import { can, currentUser, opsCap, roleHome } from '@/lib/mahar';

/**
 * Router link for the operations console. A destination the current role may not open is
 * hidden instead of offered, so a link inside a card cannot contradict the filtered sidebar.
 * A link back to the console root keeps working by retargeting to the role's own desk.
 */
export function Link(props: LinkProps) {
  const db = useMahar();
  const me = currentUser(db);
  const raw = typeof props.to === 'string' ? props.to : props.to.pathname ?? '/';
  const path = raw.split(/[?#]/)[0];
  const cap = opsCap(path);
  if (cap && !can(me?.role, cap)) {
    return path === '/ops' ? <RouterLink {...props} to={roleHome(me?.role)} /> : null;
  }
  return <RouterLink {...props} />;
}
