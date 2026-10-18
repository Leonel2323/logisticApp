import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as userService from '../services/userService';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

// Les refus du serveur (e-mail déjà utilisé, dernier admin…) ne déclenchent pas de toast :
// la boîte de dialogue concernée les affiche, au plus près de l'action.

export const USER_STATS_KEY = ['user-stats'];

// Une écriture change la liste (toutes pages et filtres) et les cartes.
function invalidateUsers(queryClient) {
  queryClient.invalidateQueries({ queryKey: ['users'] });
  queryClient.invalidateQueries({ queryKey: USER_STATS_KEY });
}

export function useUserStats() {
  return useQuery({ queryKey: USER_STATS_KEY, queryFn: userService.getUserStats });
}

export function useUsers(filters = {}) {
  return useQuery({
    queryKey: ['users', filters],
    queryFn: () => userService.getUsers(filters),
    // Pagination et filtres sans clignotement : l'ancienne page reste affichée pendant le chargement.
    placeholderData: keepPreviousData,
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: (data) => userService.createUser(data),
    onSuccess: (user) => {
      invalidateUsers(queryClient);
      showToast(`Compte « ${user.full_name} » créé.`, 'success');
    },
  });
}

/** Variables : { id, data, successMessage? }. Son propre compte : la session est relue. */
export function useUpdateUser() {
  const queryClient = useQueryClient();
  const { user: currentUser, refreshUser } = useAuth();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: ({ id, data }) => userService.updateUser(id, data),
    onSuccess: async (_user, { id, successMessage }) => {
      invalidateUsers(queryClient);
      if (id === currentUser?.id) await refreshUser();
      showToast(successMessage ?? 'Compte mis à jour.', 'success');
    },
  });
}

export function useResetUserPassword() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: ({ id, temporaryPassword }) => userService.resetUserPassword(id, temporaryPassword),
    onSuccess: (user) => {
      // Le compte passe en « mot de passe temporaire » : liste et cartes à jour.
      invalidateUsers(queryClient);
      showToast(`Mot de passe réinitialisé : « ${user.full_name} » devra le changer à sa prochaine connexion.`, 'success');
    },
  });
}
