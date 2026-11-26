const { translateMessage } = require('../../utils/translate');

const en = (message) => translateMessage(message, 'en');

describe('English messages of the invoices (values kept)', () => {
  it('translates the rules of issue and cancellation', () => {
    expect(en('2 lignes sans pièce justificative : Droits de douane, Caution conteneur. Justifiez-les ou retirez-les du dossier.')).toBe(
      '2 lines without supporting document: Droits de douane, Caution conteneur. Justify or remove them from the file.'
    );
    expect(en('1 ligne sans pièce justificative : Relevage. Justifiez-les ou retirez-les du dossier.')).toBe(
      '1 line without supporting document: Relevage. Justify or remove them from the file.'
    );
    expect(en('Identité légale du client incomplète : NIU et RCCM requis pour un client « IMP/EXP » (fiche du client KREW).')).toBe(
      'Incomplete legal identity of the client: tax number (NIU) and trade register (RCCM) required for a « IMP/EXP » client (record of client KREW).'
    );
    expect(en('Identité légale du client incomplète : numéro de CNI requis pour un client « Particulier » (fiche du client Paul).')).toBe(
      'Incomplete legal identity of the client: ID card number required for a « Particulier » client (record of client Paul).'
    );
    expect(en('Annulez d’abord la facture complémentaire FAC2600002 de ce dossier.')).toBe('Cancel the supplementary invoice FAC2600002 of this file first.');
    expect(en('L’identité légale de FORTRANS (NIU, RCCM, banque) est encore un exemple : confirmez l’émission pour continuer.')).toBe(
      'The legal identity of FORTRANS (tax number, trade register, bank) is still an example: confirm the issue to continue.'
    );
  });

  it('translates the frozen lines and files', () => {
    expect(en('Ligne facturée : elle ne se retire plus.')).toBe('Invoiced line: it can no longer be removed.');
    expect(en('Dossier facturé : annulez d’abord sa facture.')).toBe('Invoiced file: cancel its invoice first.');
    expect(en('Le dossier doit être un identifiant valide.')).toBe('The file must be a valid identifier.');
    expect(en('La sorte de facture doit être : principale, complement_debours.')).toBe('The invoice kind must be one of: principale, complement_debours.');
    expect(en('Le statut doit être : emise, annulee.')).toBe('The status must be one of: emise, annulee.');
  });
});
