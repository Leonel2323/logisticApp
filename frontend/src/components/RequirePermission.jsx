import { Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AccessDenied from './AccessDenied';

/**
 * Garde de route : rend les pages enfants seulement avec la permission, sinon la page
 * « Accès refusé » (l'adresse reste affichée, rien de la page n'est rendu).
 */
export default function RequirePermission({ permission }) {
  const { can } = useAuth();
  return can(permission) ? <Outlet /> : <AccessDenied />;
}
