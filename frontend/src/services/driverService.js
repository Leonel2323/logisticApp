import api from './api';
import { unwrapResponse } from './apiUtils';

/** Tous les chauffeurs, triés par nom, chacun avec son véhicule actuel (vehicle_id, vehicle_plate). */
export function getDrivers() {
  return unwrapResponse(api.get('/drivers'));
}
