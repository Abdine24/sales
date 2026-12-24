// Limiteur de débit minimal en mémoire (une seule instance API pour l'instant — à remplacer
// par une solution partagée type Redis si l'API est un jour répliquée sur plusieurs instances).
//
// `cle` : qui est compté. L'adresse IP par défaut ; le compte connecté pour les routes privées,
// car beaucoup de téléphones partagent la même adresse chez un opérateur mobile.
export function simpleRateLimit({ windowMs, max, cle = (req) => req.ip }) {
  const hits = new Map();
  return (req, res, next) => {
    const key = cle(req);
    const now = Date.now();
    // Oublie les compteurs périmés : sans ce ménage, la mémoire grossit à chaque nouvelle adresse.
    if (hits.size > 5000) for (const [k, e] of hits) if (now - e.start > windowMs) hits.delete(k);
    const entry = hits.get(key);
    if (!entry || now - entry.start > windowMs) {
      hits.set(key, { start: now, count: 1 });
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      return res.status(429).json({ error: 'Trop de tentatives, réessaie plus tard.' });
    }
    next();
  };
}
