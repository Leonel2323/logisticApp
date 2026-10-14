import { readId } from './listParams';

/** Id de client lu dans l'URL, ou null s'il ne peut désigner aucun client. */
export const parseClientId = readId;
