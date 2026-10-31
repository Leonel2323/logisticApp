import { useLocation } from 'react-router-dom';

/**
 * Sonde de test : affiche l'adresse atteinte (data-testid="location") et la
 * page de retour transmise par un déclencheur (data-testid="return-to"), la page
 * d'origine d'une fiche (data-testid="from") et l'état de celle-ci (data-testid="from-state") ;
 * une opération à reprendre après enregistrement (data-testid="resume").
 */
export default function LocationProbe() {
  const location = useLocation();
  return (
    <>
      <p data-testid="location">{location.pathname + location.search}</p>
      <p data-testid="return-to">{location.state?.returnTo?.to ?? ''}</p>
      <p data-testid="from">{location.state?.from ?? ''}</p>
      <p data-testid="from-state">{JSON.stringify(location.state?.fromState ?? null)}</p>
      <p data-testid="resume">{location.state?.resume ? `reprise : ${JSON.stringify(location.state.returnTo?.state ?? null)}` : ''}</p>
    </>
  );
}
