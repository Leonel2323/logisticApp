const { translateMessage } = require('../../utils/translate');

const en = (message) => translateMessage(message, 'en');

describe('English messages of the DEB files (values kept)', () => {
  it('translates the file rules with their numbers', () => {
    expect(en('Le booking #9 n’existe pas ou a été supprimé.')).toBe('Booking #9 does not exist or has been deleted.');
    expect(en('Le conteneur MSCU1234565 n’appartient pas au booking ZU1400003.')).toBe(
      'Container MSCU1234565 does not belong to booking ZU1400003.'
    );
    expect(en('Le conteneur MSCU1234565 figure déjà dans le dossier DEB2600001.')).toBe('Container MSCU1234565 is already in file DEB2600001.');
    expect(en("Le client #99 n'existe pas.")).toBe('Client #99 does not exist.');
    expect(en('Le dossier doit être au nom du client du booking ZU1400003.')).toBe('The file must be in the name of the client of booking ZU1400003.');
    expect(en('Impossible de changer le client de cette réservation : 2 dossier(s) de facturation non annulé(s) sont au nom d’un autre client.')).toBe(
      'Cannot change the client of this booking: 2 billing file(s) not cancelled are in the name of another client.'
    );
    expect(en('Impossible de supprimer cette réservation : 2 dossier(s) de facturation non annulé(s).')).toBe(
      'Cannot delete this booking: 2 billing file(s) not cancelled.'
    );
  });

  it('translates the line rules, with the expected receipt types', () => {
    expect(en('Pièce non acceptée pour « Droits de douane » : quittance du Trésor attendue.')).toBe(
      'Document not accepted for « Droits de douane »: Treasury receipt expected.'
    );
    expect(en('Pièce non acceptée pour « Acconage » : reçu du terminal ou facture du tiers attendue.')).toBe(
      'Document not accepted for « Acconage »: terminal receipt or third-party invoice expected.'
    );
    expect(en('Le tiers « Trésor public » est désactivé : choisissez-en un autre.')).toBe(
      'The third party « Trésor public » is deactivated: choose another one.'
    );
    expect(en('Le libellé « Liquidation » est désactivé : choisissez-en un autre.')).toBe('The item « Liquidation » is deactivated: choose another one.');
  });

  it('translates the field messages of the forms', () => {
    expect(en('Le montant réel doit être un montant entier positif en FCFA.')).toBe('The actual amount must be a positive whole amount in FCFA.');
    expect(en('La valeur imposable ne doit pas dépasser 1 000 milliards de FCFA.')).toBe('The taxable value must not exceed 1,000 billion FCFA.');
    expect(en('Le navire ne doit pas dépasser 100 caractères.')).toBe('The vessel must not exceed 100 characters.');
    expect(en('Le tiers doit être un identifiant valide.')).toBe('The third party must be a valid identifier.');
    expect(en('La date de la pièce ne peut pas être dans le futur.')).toBe('The document date cannot be in the future.');
    expect(en('La date de récupération est requise.')).toBe('The recovery date is required.');
    expect(en('Le statut doit être : ouvert, facture, annule.')).toBe('The status must be one of: ouvert, facture, annule.');
    expect(en('La quantité doit être un nombre entier entre 1 et 9999.')).toBe('The quantity must be a whole number between 1 and 9999.');
  });

  it('translates every fixed message of the files', () => {
    [
      'Dossier introuvable.',
      'Ligne introuvable.',
      'Dossier annulé : il ne change plus.',
      'Dossier annulé : ses lignes ne changent plus.',
      'Choisissez le booking des conteneurs du dossier.',
      'Une prestation n’a ni tiers, ni pièce, ni mode de paiement : c’est FORTRANS qui la facture.',
      'Un débours ou une caution correspond à une seule pièce : ni quantité ni prix unitaire.',
      'Le type et la référence de la pièce vont ensemble.',
      'Seule une caution payée se récupère.',
      'Le motif d’annulation doit contenir au moins 5 caractères.',
      'Impossible de supprimer un conteneur rattaché à un dossier de facturation.',
    ].forEach((message) => expect(en(message)).not.toBe(message));
  });
});
