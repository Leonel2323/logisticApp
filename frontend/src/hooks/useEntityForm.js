import { useCallback, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';

/**
 * Logique commune des formulaires de création / modification (standard
 * CLAUDE.md) : validation à la sortie du champ, récapitulatif des erreurs,
 * erreurs de l'API placées sous le bon champ, garde contre l'abandon d'une saisie.
 * La présentation est assurée par <FormLayout form={...}>.
 *
 * @param {Object} options
 * @param {Object} options.defaultValues
 * @param {Object<string, string>} options.fieldLabels - Champs du récapitulatif, dans l'ordre du formulaire.
 * @param {(values: Object, ctx: { dirtyFields: Object }) => Object|null} options.buildPayload -
 *   Données à envoyer ; null si rien n'a changé (aucun appel à l'API).
 * @param {(payload: Object) => Promise<Object>} options.save
 * @param {(saved: Object|null) => void} options.onSaved - null : rien n'avait changé.
 * @param {() => void} options.onLeave - Annuler ou abandonner la saisie.
 * @param {(message: string) => string|null} [options.errorField] - Champ visé par une erreur de l'API.
 * @param {string} options.failureMessage - Message si l'API n'en donne pas.
 */
export function useEntityForm({ defaultValues, fieldLabels, buildPayload, save, onSaved, onLeave, errorField, failureMessage }) {
  const [submitError, setSubmitError] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const summaryRef = useRef(null);
  const submitErrorRef = useRef(null);
  const savedRef = useRef(false);

  const form = useForm({
    defaultValues,
    // « Requis » n'apparaît qu'à l'envoi : quitter un champ encore vide (ou ouvert
    // d'office) n'est pas une erreur. Ensuite, la correction se valide en direct.
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    // Après un envoi refusé, le focus va au récapitulatif (pas au premier champ).
    shouldFocusError: false,
  });

  // En quittant un champ réellement modifié, ses règles de format s'appliquent
  // aussitôt (e-mail, téléphone, ordre des dates…), sans attendre l'envoi.
  const { register: baseRegister, getFieldState, trigger } = form;
  const register = useCallback(
    (name, options = {}) =>
      baseRegister(name, {
        ...options,
        onBlur: (event) => {
          options.onBlur?.(event);
          // `deps` : champs liés à revalider aussi (ex. date de fin quand le début change).
          if (getFieldState(name).isDirty) trigger([name, ...[options.deps ?? []].flat()]);
        },
      }),
    [baseRegister, getFieldState, trigger]
  );
  const methods = { ...form, register };
  const {
    setError,
    setFocus,
    formState: { errors, isDirty, dirtyFields },
  } = methods;

  const errorEntries = Object.keys(fieldLabels)
    .filter((field) => errors[field])
    .map((field) => [field, errors[field].message]);

  // Fermeture de l'onglet avec une saisie en cours : le navigateur demande confirmation.
  useEffect(() => {
    if (!isDirty) return undefined;
    function handleBeforeUnload(event) {
      if (savedRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  function handleCancel() {
    if (isDirty && !isSaving) setConfirmLeave(true);
    else onLeave();
  }

  function focusSummary() {
    // Après le rendu du récapitulatif.
    requestAnimationFrame(() => summaryRef.current?.focus());
  }

  function focusField(field) {
    setFocus(field);
    // Champ non géré par register (Combobox) : focus par son id.
    if (document.activeElement?.id !== field) document.getElementById(field)?.focus();
  }

  async function submit(values) {
    setSubmitError(null);
    const payload = buildPayload(values, { dirtyFields });
    if (payload === null) {
      onSaved(null);
      return;
    }
    setIsSaving(true);
    try {
      const saved = await save(payload);
      savedRef.current = true;
      onSaved(saved);
    } catch (err) {
      const message = err.message || failureMessage;
      // Un champ absent du formulaire (ex. numéro attribué par le serveur) : message en haut.
      const candidate = errorField?.(message) ?? null;
      const field = candidate && candidate in fieldLabels ? candidate : null;
      if (field) {
        setError(field, { type: 'server', message });
        // Les champs sont réactivés au rendu suivant (fin de la requête).
        requestAnimationFrame(() => focusField(field));
      } else {
        setSubmitError(message);
        requestAnimationFrame(() => submitErrorRef.current?.focus());
      }
    } finally {
      setIsSaving(false);
    }
  }

  return {
    methods,
    isSaving,
    submitError,
    errorEntries,
    fieldLabels,
    summaryRef,
    submitErrorRef,
    focusField,
    confirmLeave,
    closeConfirmLeave: () => setConfirmLeave(false),
    onLeave,
    handleCancel,
    onSubmit: methods.handleSubmit(submit, focusSummary),
  };
}
