import { useAuth } from '../context/AuthContext';
import { roleLabel } from '../utils/access';

export default function Dashboard() {
  const { user } = useAuth();

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900 text-balance">
        Bienvenue{user?.full_name ? `, ${user.full_name}` : ''}
      </h1>
      <p className="mt-1 text-sm text-slate-500">Connecté en tant que {roleLabel(user?.role)}.</p>
      <p className="mt-6 text-slate-500">Tableau de bord en construction.</p>
    </div>
  );
}
