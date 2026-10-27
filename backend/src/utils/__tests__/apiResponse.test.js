const { success, failure } = require('../apiResponse');

function mockRes(req) {
  const res = { req, status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis(), end: jest.fn().mockReturnThis() };
  return res;
}
const body = (res) => res.json.mock.calls[0][0];

describe('failure', () => {
  it('keeps the shape { success, data, error } and the French message by default', () => {
    const res = mockRes();
    failure(res, 'Token invalide ou expiré.', 401);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(body(res)).toEqual({ success: false, data: null, error: 'Token invalide ou expiré.' });
  });

  it('answers 500 with the generic French message when called without arguments', () => {
    const res = mockRes();
    failure(res);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(body(res).error).toBe('Erreur interne du serveur.');
  });

  it('translates for a connected account in English', () => {
    const res = mockRes({ user: { language: 'en' }, headers: {} });
    failure(res, 'Token invalide ou expiré.', 401);
    expect(body(res).error).toBe('Invalid or expired token.');
  });

  it('translates for a browser that asks for English when nobody is connected (login)', () => {
    const res = mockRes({ headers: { 'accept-language': 'en-GB,en;q=0.9' } });
    failure(res, 'Email ou mot de passe incorrect.', 401);
    expect(body(res).error).toBe('Incorrect email or password.');
  });

  it('the account language wins over the browser one', () => {
    const res = mockRes({ user: { language: 'fr' }, headers: { 'accept-language': 'en' } });
    failure(res, 'Token invalide ou expiré.', 401);
    expect(body(res).error).toBe('Token invalide ou expiré.');
  });

  it('can be told the language explicitly, or that the message is already translated', () => {
    const explicit = mockRes();
    failure(explicit, 'Token invalide ou expiré.', 401, { language: 'en' });
    expect(body(explicit).error).toBe('Invalid or expired token.');

    const done = mockRes({ user: { language: 'en' }, headers: {} });
    failure(done, 'Token invalide ou expiré.', 400, { translated: true });
    expect(body(done).error).toBe('Token invalide ou expiré.');
  });

  it('keeps a message that has no translation yet, in French', () => {
    const res = mockRes({ user: { language: 'en' }, headers: {} });
    failure(res, 'Une phrase pas encore traduite.', 400);
    expect(body(res).error).toBe('Une phrase pas encore traduite.');
  });
});

describe('success', () => {
  it('keeps the shape and the data', () => {
    const res = mockRes();
    success(res, { id: 1 }, 201);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(body(res)).toEqual({ success: true, data: { id: 1 }, error: null });
  });

  it('sends nothing for a 204', () => {
    const res = mockRes();
    success(res, null, 204);
    expect(res.end).toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it('translates a response that only carries a message', () => {
    const res = mockRes({ user: { language: 'en' }, headers: {} });
    success(res, { message: 'Mot de passe modifié.' });
    expect(body(res).data).toEqual({ message: 'Password changed.' });
  });

  it('never touches data: a record whose field is named message is left alone', () => {
    const res = mockRes({ user: { language: 'en' }, headers: {} });
    success(res, { id: 1, message: 'Mot de passe modifié.' });
    expect(body(res).data).toEqual({ id: 1, message: 'Mot de passe modifié.' });

    const list = mockRes({ user: { language: 'en' }, headers: {} });
    success(list, [{ message: 'Mot de passe modifié.' }]);
    expect(body(list).data).toEqual([{ message: 'Mot de passe modifié.' }]);
  });
});
