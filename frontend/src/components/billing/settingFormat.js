import i18n from '../../i18n';
import { formatLongDate, formatNumber } from '../../i18n/format';
import { bpToPercent, effectiveRate } from '../../utils/billing';

// Affichage des paramètres de facturation, dans la langue en cours.

/** 19.25 → « 19,25 % » en français, « 19.25% » en anglais. */
export function formatPercent(value) {
  const number = formatNumber(value, { maximumFractionDigits: 2 });
  return (i18n.resolvedLanguage ?? i18n.language) === 'en' ? `${number}%` : `${number} %`;
}

/** Valeur d'un paramètre résumée sur une ligne (historique, changement programmé). */
export function summarizeSetting(key, value) {
  const t = i18n.getFixedT(null, 'billing');
  if (!value) return t('common.noValue');
  switch (key) {
    case 'vat':
      return `${formatPercent(effectiveRate(value))} (${t('settings.vat.breakdown', {
        base: formatPercent(bpToPercent(value.base_rate_bp)),
        additional: formatPercent(value.additional_pct),
      })})`;
    case 'alert_thresholds':
      return ['unpaid_days', 'missing_receipt_days', 'caution_days']
        .map((field) => `${t(`settings.thresholds.${field}`)} ${t('settings.thresholds.days', { count: value[field] })}`)
        .join(' · ');
    case 'legal_identity':
      return [value.company_name, value.niu, value.city].filter(Boolean).join(' · ');
    case 'billing_start_date':
      return formatLongDate(value.date);
    default:
      return t('common.noValue');
  }
}

/** Taux de base dans un champ de saisie : « 17,5 » en français, « 17.5 » en anglais. */
export const percentInput = (bp) => formatNumber(bpToPercent(bp), { maximumFractionDigits: 2, useGrouping: false });
