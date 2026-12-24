import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

const origine = (url: string | undefined, defaut: string) => new URL(url || defaut).origin;

/**
 * Inscrit dans la page la liste de ce qu'elle a le droit de charger. GitHub Pages ne permet pas
 * d'envoyer d'en-têtes, d'où la balise. Si un texte piégé réussissait à se glisser dans la page, le
 * navigateur refuserait d'exécuter son script ou d'envoyer des données ailleurs qu'à notre API.
 * Uniquement dans le site compilé : le serveur de développement injecte ses propres scripts.
 */
export function politiqueDeSecurite(): Plugin {
  let api = '';
  let connexion = '';
  return {
    name: 'politique-de-securite',
    apply: 'build',
    configResolved({ env }) {
      // Mêmes valeurs par défaut que src/services/api.ts et src/services/supabase.ts.
      api = origine(env.VITE_API_URL, 'https://api.azanga.tech');
      connexion = origine(env.VITE_SUPABASE_URL, 'https://xyz-apple-vente.supabase.co');
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        // Le petit script du thème est autorisé par son empreinte, aucun autre script en ligne.
        const empreintes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
          ([, code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`
        );
        const regles = [
          "default-src 'self'",
          `script-src 'self' ${empreintes.join(' ')}`,
          "style-src 'self' 'unsafe-inline'",
          // https: pour les photos d'anciens produits, hébergées ailleurs.
          `img-src 'self' data: blob: https: ${api}`,
          "font-src 'self' data:",
          `connect-src 'self' ${api} ${connexion}`,
          // Factures PDF affichées dans la visionneuse du navigateur pour être imprimées.
          "frame-src 'self' blob:",
          "object-src 'self' blob:",
          "base-uri 'none'",
          "form-action 'self'",
        ];
        const balise = `<meta http-equiv="Content-Security-Policy" content="${regles.join('; ')}" />`;
        return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    ${balise}`);
      },
    },
  };
}
