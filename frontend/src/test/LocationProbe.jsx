import { useLocation } from 'react-router-dom';

/**
 * Sonde de test : affiche l'adresse atteinte (data-testid="location") et la
 * page de retour transmise par un déclencheur (data-testid="return-to").
 */
export default function LocationProbe() {
  const location = useLocation();
  return (
    <>
      <p data-testid="location">{location.pathname + location.search}</p>
      <p data-testid="return-to">{location.state?.returnTo?.to ?? ''}</p>
      <p data-testid="from">{location.state?.from ?? ''}</p>
    </>
  );
}
