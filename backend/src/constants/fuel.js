// Source unique des règles du carburant (modèle, validation Joi, interface, service IA).
// Les bornes de saisie doivent rester alignées sur les contraintes en base
// (migration 20261019000001) : un test le vérifie.

// Saisie d'un ravitaillement.
const FUEL_MAX_LITERS = 1000;
const FUEL_MAX_AMOUNT = 9999999999999.99; // numeric(15, 2)
const FUEL_MAX_MILEAGE = 9999999; // compteur à 7 chiffres
const FUEL_STATION_MAX_LENGTH = 100;

// Détection d'anomalies : une transaction est comparée aux autres, jamais à elle-même.
// - consommation (L/100 km) supérieure à 2 fois la moyenne pondérée du véhicule ;
// - prix du litre supérieur à 1,5 fois la moyenne de la flotte sur les 90 jours précédents.
// En dessous de 3 transactions de référence, aucun verdict (historique insuffisant).
const CONSUMPTION_ANOMALY_RATIO = 2;
const PRICE_ANOMALY_RATIO = 1.5;
const PRICE_REFERENCE_DAYS = 90;
const ANOMALY_MIN_SAMPLES = 3;

const ANOMALY_CODES = Object.freeze({
  HIGH_CONSUMPTION: 'consommation_elevee',
  HIGH_PRICE: 'prix_litre_eleve',
});

// Évolution mensuelle d'un véhicule : les 12 derniers mois par défaut.
const VEHICLE_HISTORY_MONTHS = 12;

module.exports = {
  FUEL_MAX_LITERS,
  FUEL_MAX_AMOUNT,
  FUEL_MAX_MILEAGE,
  FUEL_STATION_MAX_LENGTH,
  CONSUMPTION_ANOMALY_RATIO,
  PRICE_ANOMALY_RATIO,
  PRICE_REFERENCE_DAYS,
  ANOMALY_MIN_SAMPLES,
  ANOMALY_CODES,
  VEHICLE_HISTORY_MONTHS,
};
