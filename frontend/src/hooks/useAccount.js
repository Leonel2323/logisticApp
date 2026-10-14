import { useMutation } from '@tanstack/react-query';
import * as authService from '../services/authService';
import { unwrapResponse } from '../services/apiUtils';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

/** Mon profil : enregistre le nom et met la session à jour avec la réponse du serveur. */
export function useUpdateProfile() {
  const { updateUser } = useAuth();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: (data) => unwrapResponse(authService.updateProfile(data)),
    onSuccess: (user) => {
      updateUser(user);
      showToast('Profil mis à jour.', 'success');
    },
  });
}

/** Changement de mot de passe par l'utilisateur : relit le compte (fin du mot de passe temporaire). */
export function useChangePassword() {
  const { refreshUser } = useAuth();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: (data) => unwrapResponse(authService.changePassword(data)),
    onSuccess: async () => {
      await refreshUser();
      showToast('Mot de passe modifié.', 'success');
    },
  });
}
