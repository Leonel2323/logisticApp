import { useMutation } from '@tanstack/react-query';
import i18n from '../i18n';
import * as authService from '../services/authService';
import { unwrapResponse } from '../services/apiUtils';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

/**
 * Mon profil : enregistre le nom ou l'adresse e-mail (avec le mot de passe actuel) et met la session à jour avec
 * la réponse du serveur.
 */
export function useUpdateProfile() {
  const { updateUser } = useAuth();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: (data) => unwrapResponse(authService.updateProfile(data)),
    onSuccess: (user, variables) => {
      updateUser(user);
      showToast(i18n.t(variables?.email ? 'profile:email.toast' : 'profile:form.toast'), 'success');
    },
  });
}

/**
 * Langue du compte : enregistrée côté serveur (la même sur tous les appareils), puis appliquée à l'interface
 * par la session. La confirmation s'écrit dans la NOUVELLE langue.
 */
export function useUpdateLanguage() {
  const { updateUser } = useAuth();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: (language) => unwrapResponse(authService.updateProfile({ language })),
    onSuccess: (user) => {
      updateUser(user);
      showToast(i18n.t('profile:language.saved', { lng: user.language }), 'success');
    },
  });
}

/** Changement de mot de passe par l'utilisateur : relit le compte (fin du mot de passe temporaire). */
export function useChangePassword() {
  const { refreshUser, replaceToken } = useAuth();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: (data) => unwrapResponse(authService.changePassword(data)),
    onSuccess: async (result) => {
      // Le serveur ferme les autres sessions ; celle-ci continue avec le jeton qu'il vient d'émettre.
      if (result?.token) replaceToken(result.token);
      await refreshUser();
      showToast(i18n.t('auth:passwordForm.toast'), 'success');
    },
  });
}
