// Sans réponse du serveur, axios ne fournit qu'un message technique en anglais
// ("Network Error", "timeout of … exceeded") : on le remplace par une phrase utile.
const NETWORK_MESSAGE = 'Impossible de joindre le serveur. Vérifiez votre connexion, puis réessayez.';
const TIMEOUT_MESSAGE = 'Le serveur met trop de temps à répondre. Réessayez dans un instant.';

function errorMessage(err) {
  const apiMessage = err.response?.data?.error;
  if (apiMessage) return apiMessage;
  if (!err.response && err.code === 'ECONNABORTED') return TIMEOUT_MESSAGE;
  if (!err.response && (err.code === 'ERR_NETWORK' || err.message === 'Network Error')) return NETWORK_MESSAGE;
  return err.message || 'Une erreur est survenue.';
}

export async function unwrapResponse(promise) {
  try {
    const { data } = await promise;
    return data.data;
  } catch (err) {
    const apiError = new Error(errorMessage(err));
    apiError.status = err.response?.status;
    apiError.data = err.response?.data;
    throw apiError;
  }
}
