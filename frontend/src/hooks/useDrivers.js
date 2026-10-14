import { useQuery } from '@tanstack/react-query';
import * as driverService from '../services/driverService';

export const DRIVERS_KEY = ['drivers'];

/** « Jean Mbarga » */
export const driverName = (driver) => [driver?.first_name, driver?.last_name].filter(Boolean).join(' ');

/**
 * Tous les chauffeurs avec leur véhicule actuel. La flotte en compte quelques dizaines :
 * une seule requête, la recherche se fait dans la liste (Combobox).
 */
export function useDrivers({ enabled = true } = {}) {
  return useQuery({
    queryKey: DRIVERS_KEY,
    queryFn: driverService.getDrivers,
    enabled,
    // Une affectation la rafraîchit ; sinon, inutile de la recharger à chaque ouverture.
    staleTime: 30_000,
  });
}
