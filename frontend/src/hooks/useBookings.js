import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as bookingService from '../services/bookingService';
import { retryUnlessNotFound } from './queryRetry';

// Fiches clients : leur nombre de bookings (et le blocage de la suppression)
// dépend des bookings. Préfixe de clientKey() (useClients).
const CLIENT_DETAILS = ['client'];

// Clés du détail : l'id arrive en texte depuis l'URL ("7") et en nombre depuis
// l'API (7). Normalisé, sinon une mutation ne retrouve pas le détail en cache.
export const bookingKey = (id) => ['booking', String(id)];
export const bookingStatsKey = (id) => ['booking-stats', String(id)];
// Cartes de la liste (bookings par statut) : changent avec les bookings et leurs conteneurs.
export const BOOKING_LIST_STATS_KEY = ['booking-list-stats'];

export function useBookings(filters = {}) {
  return useQuery({
    queryKey: ['bookings', filters],
    queryFn: () => bookingService.getBookings(filters),
    // Changement de page ou de filtre : la liste affichée reste en place (et le focus avec).
    placeholderData: keepPreviousData,
  });
}

export function useBookingListStats() {
  return useQuery({ queryKey: BOOKING_LIST_STATS_KEY, queryFn: bookingService.getBookingListStats });
}

export function useBooking(id) {
  return useQuery({
    queryKey: bookingKey(id),
    queryFn: () => bookingService.getBookingById(id),
    enabled: Boolean(id),
    retry: retryUnlessNotFound,
  });
}

export function useBookingStats(id) {
  return useQuery({
    queryKey: bookingStatsKey(id),
    queryFn: () => bookingService.getBookingStats(id),
    enabled: !!id,
    staleTime: 30_000,
    retry: retryUnlessNotFound,
  });
}

export function useCreateBooking() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data) => bookingService.createBooking(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      queryClient.invalidateQueries({ queryKey: BOOKING_LIST_STATS_KEY });
      queryClient.invalidateQueries({ queryKey: CLIENT_DETAILS });
    },
  });
}

export function useUpdateBooking() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }) => bookingService.updateBooking(id, data),
    onSuccess: (_result, { id }) => {
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      queryClient.invalidateQueries({ queryKey: BOOKING_LIST_STATS_KEY });
      queryClient.invalidateQueries({ queryKey: bookingKey(id) });
      queryClient.invalidateQueries({ queryKey: bookingStatsKey(id) });
      queryClient.invalidateQueries({ queryKey: CLIENT_DETAILS });
    },
  });
}

export function useShippingCompanies() {
  return useQuery({
    queryKey: ['bookings', 'shipping-companies'],
    queryFn: () => bookingService.getShippingCompanies(),
    staleTime: 5 * 60 * 1000,
  });
}

export function useDeleteBooking() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id) => bookingService.deleteBooking(id),
    onSuccess: (_result, id) => {
      // Retirés plutôt qu'invalidés : les recharger donnerait un 404.
      queryClient.removeQueries({ queryKey: bookingKey(id) });
      queryClient.removeQueries({ queryKey: bookingStatsKey(id) });
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      queryClient.invalidateQueries({ queryKey: BOOKING_LIST_STATS_KEY });
      queryClient.invalidateQueries({ queryKey: CLIENT_DETAILS });
    },
  });
}

/** Lecture d'un document de booking (aucune écriture : aucun cache à invalider). */
export function useReadBookingDocument() {
  return useMutation({ mutationFn: (file) => bookingService.readBookingDocument(file) });
}
