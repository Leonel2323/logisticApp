const { translateMessage } = require('../../utils/translate');
const receiptValidation = require('../../validations/receiptValidation');

const en = (message) => translateMessage(message, 'en');

describe('English messages of the receipts', () => {
  it('translates the rules of the service', () => {
    expect(en('Remboursement trop élevé : le client n’a que 200 000 FCFA à recevoir.')).toBe('Refund too high: the client is only owed 200 000 FCFA.');
    expect(en('Aucun trop-perçu à rembourser sur ce dossier.')).toBe('No overpayment to refund on this file.');
    expect(en('Encaissement déjà annulé.')).toBe('Receipt already reversed.');
  });

  it('translates every message of the validation (no French left over)', () => {
    const messages = [];
    const check = (payload) => {
      const { error } = receiptValidation.create.validate(payload, { abortEarly: false });
      error?.details.forEach((detail) => messages.push(detail.message));
    };
    check({});
    check({ kind: 'x', amount: 0, received_on: '2999-01-01', method: 'x' });
    check({ kind: 'provision', amount: 1.5, received_on: '2026-02-30', method: 'virement' });
    check({ kind: 'provision', amount: 5, received_on: '2026-01-01', method: 'cheque', reference: 'x'.repeat(61), note: 'n'.repeat(301) });
    expect(messages.length).toBeGreaterThan(8);
    messages.forEach((message) => expect(en(message)).not.toBe(message));
  });
});
