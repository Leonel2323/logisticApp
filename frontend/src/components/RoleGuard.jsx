import { useAuth } from '../context/AuthContext';

/**
 * Affiche son contenu seulement si l'utilisateur a la permission. Simple confort
 * d'affichage : le backend refuse de toute façon l'action (403).
 *
 * @param {Object} props
 * @param {string} props.permission - ex. "bookings:create"
 * @param {import('react').ReactNode} [props.fallback=null] - affiché à la place, sinon rien
 */
export default function RoleGuard({ permission, children, fallback = null }) {
  const { can } = useAuth();
  return can(permission) ? children : fallback;
}
