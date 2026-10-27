import api from './api';

export function login(email, password) {
  return api.post('/auth/login', { email, password });
}

export function me() {
  return api.get('/auth/me');
}

/** Mon profil : le nom et la langue se modifient (rôle, statut, délégation : admin). */
export function updateProfile(data) {
  return api.patch('/auth/me', data);
}

export function changePassword({ current_password, new_password }) {
  return api.post('/auth/change-password', { current_password, new_password });
}

export function logout() {
  return api.post('/auth/logout');
}
