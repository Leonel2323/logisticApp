import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Modal from '../Modal';
import { useToast } from '../../context/ToastContext';
import { useCreateThirdParty, useUpdateThirdParty } from '../../hooks/useBilling';
import { THIRD_PARTY_KINDS, isValidNiu, normalizeNiu } from '../../utils/billing';
import { DialogActions, ErrorSummary, Field, FormError, SelectInput, TextInput, useDialogForm, useGuardedClose } from './billingUi';

const EMPTY = { name: '', kind: '', code: '', niu: '', active: true };
const CODE_PATTERN = /^[A-Z0-9-]{2,20}$/;

// Valeurs telles que le serveur les enregistre : la comparaison avec la fiche ne voit que les vrais changements.
const normalized = (values) => ({
  name: values.name.trim(),
  kind: values.kind,
  code: values.code.trim().toUpperCase(),
  niu: normalizeNiu(values.niu),
  active: Boolean(values.active),
});

// Refus du serveur qui vise un champ : affiché sous ce champ, pas en bandeau.
function serverField(message) {
  if (/tiers « .+ » existe déjà|third party « .+ » already exists|nom du tiers|third-party name/i.test(message)) return 'name';
  if (/code (de|du) tiers|third-party code/i.test(message)) return 'code';
  if (/\bNIU\b|tax number/i.test(message)) return 'niu';
  if (/catégorie du tiers|third-party category/i.test(message)) return 'kind';
  return null;
}

/**
 * Création ou modification d'un tiers payé (responsables). Modification : seuls les champs changés partent.
 * @param {{ open: boolean, thirdParty?: Object|null, onClose: () => void }} props
 */
export default function ThirdPartyDialog({ open, thirdParty = null, onClose }) {
  const { t } = useTranslation('billing');
  const ids = useId();
  const { showToast } = useToast();
  const create = useCreateThirdParty();
  const update = useUpdateThirdParty();
  const editing = Boolean(thirdParty);
  const [formError, setFormError] = useState(null);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    setFocus,
    formState: { errors, isSubmitting, isDirty, submitCount },
  } = useDialogForm(EMPTY);
  const guard = useGuardedClose(isDirty, onClose);
  const labels = {
    name: t('thirdParties.dialog.name'),
    kind: t('thirdParties.dialog.kind'),
    code: t('thirdParties.dialog.code'),
    niu: t('thirdParties.dialog.niu'),
  };

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    reset(
      thirdParty
        ? { name: thirdParty.name, kind: thirdParty.kind, code: thirdParty.code, niu: thirdParty.niu ?? '', active: thirdParty.active }
        : EMPTY
    );
  }, [open, thirdParty, reset]);

  async function onSubmit(values) {
    setFormError(null);
    const next = normalized(values);
    let payload;
    if (editing) {
      const before = normalized({ ...EMPTY, ...thirdParty, niu: thirdParty.niu ?? '' });
      payload = Object.fromEntries(Object.entries(next).filter(([key, value]) => value !== before[key]));
      if (Object.keys(payload).length === 0) {
        onClose();
        return;
      }
    } else {
      payload = { name: next.name, kind: next.kind };
      if (next.code) payload.code = next.code;
      if (next.niu) payload.niu = next.niu;
    }
    try {
      const saved = editing ? await update.mutateAsync({ id: thirdParty.id, data: payload }) : await create.mutateAsync(payload);
      showToast(editing ? t('thirdParties.updated', { name: saved.name }) : t('thirdParties.created', { name: saved.name, code: saved.code }));
      onClose();
    } catch (err) {
      const field = serverField(err.message ?? '');
      if (field) setError(field, { type: 'server', message: err.message }, { shouldFocus: true });
      else setFormError(err.message);
    }
  }

  const field = (name) => `${ids}-${name}`;

  return (
    <Modal
      open={open}
      title={t(editing ? 'thirdParties.dialog.editTitle' : 'thirdParties.dialog.createTitle')}
      description={t('thirdParties.dialog.description')}
      onClose={guard.requestClose}
      busy={isSubmitting}
      size="lg"
    >
      <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <FormError message={formError} />
        <ErrorSummary errors={errors} labels={labels} submitCount={submitCount} onSelect={(field) => setFocus(field)} />
        <Field id={field('name')} label={t('thirdParties.dialog.name')} required error={errors.name?.message}>
          {(aria) => (
            <TextInput
              id={field('name')}
              autoComplete="organization"
              maxLength={150}
              error={errors.name}
              {...aria}
              {...register('name', {
                validate: (value) => {
                  const length = value.trim().length;
                  return (length >= 2 && length <= 150) || t('thirdParties.dialog.nameLength');
                },
              })}
            />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={field('kind')} label={t('thirdParties.dialog.kind')} required error={errors.kind?.message}>
            {(aria) => (
              <SelectInput
                id={field('kind')}
                error={errors.kind}
                {...aria}
                {...register('kind', { validate: (value) => THIRD_PARTY_KINDS.includes(value) || t('thirdParties.dialog.kindRequired') })}
              >
                <option value="">{t('thirdParties.dialog.kindPlaceholder')}</option>
                {THIRD_PARTY_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {t(`kinds.${kind}`)}
                  </option>
                ))}
              </SelectInput>
            )}
          </Field>
          <Field
            id={field('code')}
            label={t('thirdParties.dialog.code')}
            hint={t(editing ? 'thirdParties.dialog.codeHintEdit' : 'thirdParties.dialog.codeHint')}
            error={errors.code?.message}
          >
            {(aria) => (
              <TextInput
                id={field('code')}
                maxLength={20}
                autoCapitalize="characters"
                spellCheck={false}
                className="font-mono uppercase"
                error={errors.code}
                {...aria}
                {...register('code', {
                  validate: (value) => {
                    const code = value.trim().toUpperCase();
                    if (!code) return !editing || t('thirdParties.dialog.codeInvalid');
                    return CODE_PATTERN.test(code) || t('thirdParties.dialog.codeInvalid');
                  },
                })}
              />
            )}
          </Field>
        </div>
        <Field id={field('niu')} label={t('thirdParties.dialog.niu')} hint={t('thirdParties.dialog.niuHint')} error={errors.niu?.message}>
          {(aria) => (
            <TextInput
              id={field('niu')}
              maxLength={20}
              autoCapitalize="characters"
              spellCheck={false}
              className="font-mono uppercase tracking-wide"
              error={errors.niu}
              {...aria}
              {...register('niu', { validate: (value) => !normalizeNiu(value) || isValidNiu(value) || t('thirdParties.dialog.niuInvalid') })}
            />
          )}
        </Field>
        {editing && (
          <label htmlFor={field('active')} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-1">
            <input id={field('active')} type="checkbox" className="h-4 w-4 shrink-0 accent-slate-900" {...register('active')} />
            <span className="text-sm text-slate-800">{t('thirdParties.dialog.active')}</span>
          </label>
        )}
        <DialogActions onCancel={guard.requestClose} busy={isSubmitting} guard={guard} />
      </form>
    </Modal>
  );
}
