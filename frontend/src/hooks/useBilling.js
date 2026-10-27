import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as billingService from '../services/billingService';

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

/** Plan comptable : il change rarement, gardé 10 minutes. */
export function useAccounts(enabled = true) {
  return useQuery({ queryKey: ['chart-of-accounts'], queryFn: billingService.getAccounts, staleTime: 10 * 60 * 1000, enabled });
}
