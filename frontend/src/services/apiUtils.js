import i18n from '../i18n';

// Sans réponse du serveur, axios ne fournit qu'un message technique en anglais
// ("Network Error", "timeout of … exceeded") : on le remplace par une phrase utile, dans la langue en
// cours (common.json, errors.*). Un message envoyé par le serveur est déjà dans la langue du compte.
function errorMessage(err) {
  const apiMessage = err.response?.data?.error;
  if (apiMessage) return apiMessage;
  if (!err.response && err.code === 'ECONNABORTED') return i18n.t('common:errors.timeout');
  if (!err.response && (err.code === 'ERR_NETWORK' || err.message === 'Network Error')) return i18n.t('common:errors.network');
  return err.message || i18n.t('common:errors.generic');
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
