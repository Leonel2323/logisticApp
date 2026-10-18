import { forwardRef } from 'react';
import { Link } from 'react-router-dom';
import { useFromHere } from '../hooks/useReturnTo';

/**
 * Lien vers une autre page qui lui transmet la page courante (adresse, filtres et
 * état) : son bouton de retour ramène ici (`useOrigin`). Un `state` explicite prime.
 */
const OriginLink = forwardRef(function OriginLink({ state, ...props }, ref) {
  const fromHere = useFromHere();
  return <Link ref={ref} state={state ?? fromHere} {...props} />;
});

export default OriginLink;
