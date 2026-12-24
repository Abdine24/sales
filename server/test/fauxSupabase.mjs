// Faux service Supabase Auth pour les tests : écoute sur localhost uniquement, ne connaît que
// les comptes créés par les tests. Signe de vrais jetons ES256 vérifiés par l'API via son JWKS,
// comme en production.
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

export const CLE_SERVICE = 'cle-service-de-test';

export async function demarrerFauxSupabase(port) {
  const issuer = `http://localhost:${port}/auth/v1`;
  const { publicKey, privateKey } = await generateKeyPair('ES256', { extractable: true });
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: 'ES256', use: 'sig' };
  const comptes = new Map(); // id -> { id, email, password }

  const creer = (email, password, id = randomUUID()) => {
    const compte = { id, email, password };
    comptes.set(id, compte);
    return compte;
  };

  // `options` permet aux tests de sécurité de fabriquer des jetons invalides.
  const jeton = (compte, { cle = privateKey, emetteur = issuer, expiration = '1h' } = {}) =>
    new SignJWT({ email: compte.email, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test' })
      .setSubject(compte.id)
      .setIssuer(emetteur)
      .setIssuedAt()
      .setExpirationTime(expiration)
      .sign(cle);

  const serveur = http.createServer(async (req, res) => {
    let brut = '';
    for await (const morceau of req) brut += morceau;
    const body = brut ? JSON.parse(brut) : {};
    const chemin = new URL(req.url, 'http://localhost').pathname.replace('/auth/v1', '');
    const repondre = (status, data) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(data));
    };

    if (chemin === '/.well-known/jwks.json') return repondre(200, { keys: [jwk] });
    if (chemin.startsWith('/admin/users')) {
      if (req.headers.authorization !== `Bearer ${CLE_SERVICE}`) return repondre(401, { msg: 'refusé' });
      const id = chemin.split('/')[3];
      if (req.method === 'POST') {
        if ([...comptes.values()].some((c) => c.email === body.email)) {
          return repondre(422, { code: 422, error_code: 'email_exists', msg: 'A user with this email address has already been registered' });
        }
        const compte = creer(body.email, body.password);
        return repondre(200, { id: compte.id, email: compte.email });
      }
      if (!comptes.has(id)) return repondre(404, { msg: 'User not found' });
      if (req.method === 'PUT') Object.assign(comptes.get(id), body);
      return repondre(200, { id, email: comptes.get(id).email });
    }
    return repondre(404, { msg: 'route inconnue' });
  });
  await new Promise((resolve) => serveur.listen(port, '127.0.0.1', resolve));

  return { comptes, creer, jeton, arreter: () => new Promise((resolve) => serveur.close(resolve)) };
}
