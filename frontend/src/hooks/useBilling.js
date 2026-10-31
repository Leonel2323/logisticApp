import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as billingService from '../services/billingService';
import { retryUnlessNotFound } from './queryRetry';

// Clés : ['billing-settings'] (vue d'ensemble et historiques), ['third-parties'] et ['billing-items'] (pages
// filtrées) ; une invalidation de la racine rafraîchit tout ce qui en dépend.
export const SETTINGS_KEY = ['billing-settings'];
const THIRD_PARTIES_KEY = ['third-parties'];
const BILLING_ITEMS_KEY = ['billing-items'];

export function useSettings() {
  return useQuery({ queryKey: SETTINGS_KEY, queryFn: billingService.getSettings });
}

/** Historique d'un paramètre, chargé à l'ouverture de sa fenêtre seulement. */
export function useSettingHistory(key, enabled) {
  return useQuery({
    queryKey: [...SETTINGS_KEY, 'history', key],
    queryFn: () => billingService.getSettingHistory(key),
    enabled: Boolean(key) && enabled,
  });
}

export function useSaveSetting() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ key, value, effectiveFrom }) => billingService.saveSetting(key, value, effectiveFrom),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: SETTINGS_KEY }),
  });
}

export function useThirdParties(filters) {
  return useQuery({
    queryKey: [...THIRD_PARTIES_KEY, filters],
    queryFn: () => billingService.getThirdParties(filters),
    placeholderData: keepPreviousData,
  });
}

function useInvalidatingMutation(mutationFn, key) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => queryClient.invalidateQueries({ queryKey: key }) });
}

export const useCreateThirdParty = () => useInvalidatingMutation((data) => billingService.createThirdParty(data), THIRD_PARTIES_KEY);
export const useUpdateThirdParty = () =>
  useInvalidatingMutation(({ id, data }) => billingService.updateThirdParty(id, data), THIRD_PARTIES_KEY);
export const useDeleteThirdParty = () => useInvalidatingMutation((id) => billingService.deleteThirdParty(id), THIRD_PARTIES_KEY);

export function useBillingItems(filters) {
  return useQuery({
    queryKey: [...BILLING_ITEMS_KEY, filters],
    queryFn: () => billingService.getBillingItems(filters),
    placeholderData: keepPreviousData,
  });
}

export const useCreateBillingItem = () => useInvalidatingMutation((data) => billingService.createBillingItem(data), BILLING_ITEMS_KEY);
export const useUpdateBillingItem = () =>
  useInvalidatingMutation(({ id, data }) => billingService.updateBillingItem(id, data), BILLING_ITEMS_KEY);
export const useDeleteBillingItem = () => useInvalidatingMutation((id) => billingService.deleteBillingItem(id), BILLING_ITEMS_KEY);

// Dossiers DEB : ['billing-files', filtres] (pages) et ['billing-files', 'detail', id] (fiche, id en texte).
// Toute écriture rafraîchit la racine ; une ligne verrouille son libellé (catalogue rafraîchi aussi). Ouvrir,
// modifier ou annuler un dossier change ce qui est supprimable (client, booking, conteneurs) : rafraîchis aussi.
export const BILLING_FILES_KEY = ['billing-files'];
export const billingFileKey = (id) => [...BILLING_FILES_KEY, 'detail', String(id)];

export function useBillingFiles(filters) {
  return useQuery({
    queryKey: [...BILLING_FILES_KEY, filters],
    queryFn: () => billingService.getBillingFiles(filters),
    placeholderData: keepPreviousData,
  });
}

export function useBillingFile(id) {
  return useQuery({
    queryKey: billingFileKey(id),
    queryFn: () => billingService.getBillingFile(id),
    enabled: Boolean(id),
    retry: retryUnlessNotFound,
  });
}

// Le tableau de bord (chiffres et alertes de facturation compris) se rafraîchit après toute écriture (queryClient).
function useFileMutation(mutationFn, extraKeys = []) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (data) => {
      if (data?.id && data?.number) queryClient.setQueryData(billingFileKey(data.id), data);
      [BILLING_FILES_KEY, ...extraKeys].forEach((queryKey) => queryClient.invalidateQueries({ queryKey }));
    },
  });
}

const LINKED_KEYS = [['bookings'], ['clients'], ['containers']];
export const useCreateBillingFile = () => useFileMutation((data) => billingService.createBillingFile(data), LINKED_KEYS);
export const useUpdateBillingFile = () => useFileMutation(({ id, data }) => billingService.updateBillingFile(id, data), LINKED_KEYS);
export const useCancelBillingFile = () => useFileMutation(({ id, reason }) => billingService.cancelBillingFile(id, reason), LINKED_KEYS);
export const useAddFileLine = () => useFileMutation(({ fileId, data }) => billingService.addFileLine(fileId, data), [BILLING_ITEMS_KEY]);
export const useUpdateFileLine = () =>
  useFileMutation(({ fileId, lineId, data }) => billingService.updateFileLine(fileId, lineId, data), [BILLING_ITEMS_KEY]);
export const useRemoveFileLine = () => useFileMutation(({ fileId, lineId }) => billingService.removeFileLine(fileId, lineId));

// Factures : ['invoices', filtres] et ['invoices', 'detail', id]. Émettre ou annuler change le dossier (statut,
// lignes figées, liste de ses factures) : le dossier est rafraîchi aussi, et inversement.
export const INVOICES_KEY = ['invoices'];
export const invoiceKey = (id) => [...INVOICES_KEY, 'detail', String(id)];
export const invoicePreviewKey = (fileId) => [...BILLING_FILES_KEY, 'invoice-preview', String(fileId)];

// Encaissements : la situation de paiement du dossier change, et la fiche de chacune de ses factures la montre.
export const useCreateReceipt = () => useFileMutation(({ fileId, data }) => billingService.createReceipt(fileId, data), [INVOICES_KEY]);
export const useReverseReceipt = () => useFileMutation(({ id, reason }) => billingService.reverseReceipt(id, reason), [INVOICES_KEY]);

export function useInvoices(filters) {
  return useQuery({ queryKey: [...INVOICES_KEY, filters], queryFn: () => billingService.getInvoices(filters), placeholderData: keepPreviousData });
}

export function useInvoice(id) {
  return useQuery({ queryKey: invoiceKey(id), queryFn: () => billingService.getInvoice(id), enabled: Boolean(id), retry: retryUnlessNotFound });
}

/** Aperçu relu à chaque ouverture de la fenêtre d'émission : ce qui est montré est ce qui sera émis. */
export function useInvoicePreview(fileId, enabled) {
  return useQuery({
    queryKey: invoicePreviewKey(fileId),
    queryFn: () => billingService.getInvoicePreview(fileId),
    enabled: Boolean(fileId) && enabled,
    staleTime: 0,
    gcTime: 0,
    retry: retryUnlessNotFound,
  });
}

function useInvoiceMutation(mutationFn) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (invoice) => {
      if (invoice?.id) queryClient.setQueryData(invoiceKey(invoice.id), invoice);
      [INVOICES_KEY, BILLING_FILES_KEY].forEach((queryKey) => queryClient.invalidateQueries({ queryKey }));
    },
  });
}

export const useIssueInvoice = () => useInvoiceMutation(({ fileId, data }) => billingService.issueInvoice(fileId, data));
export const useCancelInvoice = () => useInvoiceMutation(({ id, reason }) => billingService.cancelInvoice(id, reason));

/** Plan comptable : il change rarement, gardé 10 minutes. */
export function useAccounts(enabled = true) {
  return useQuery({ queryKey: ['chart-of-accounts'], queryFn: billingService.getAccounts, staleTime: 10 * 60 * 1000, enabled });
}
