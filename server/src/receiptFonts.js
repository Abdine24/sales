// Police des factures PDF : Inter, comme l'application. Les fichiers (licence OFL, voir
// fonts/LICENSE-Inter.txt) sont embarqués dans le HTML : aucun appel réseau pendant le rendu, et
// le même résultat quelle que soit la machine. Un caractère absent d'Inter (nom de client en
// arabe, par exemple) est rendu par les polices installées dans l'image Docker.
import { readFileSync } from 'node:fs';

const police = (poids) => {
  const donnees = readFileSync(new URL(`./fonts/inter-${poids}.ttf`, import.meta.url)).toString('base64');
  return `@font-face{font-family:Inter;font-weight:${poids};src:url(data:font/ttf;base64,${donnees}) format("truetype");}`;
};

/** À poser dans une balise <style> du document. */
export const RECEIPT_FONT_FACES = [400, 600, 700].map(police).join('');

// Noms sans guillemets (identifiants CSS valides) : la pile peut être insérée aussi bien dans une
// feuille de style que dans un attribut style="..." ou style='...' sans le casser.
export const RECEIPT_FONT_STACK = 'Inter, Liberation Sans, Noto Sans, sans-serif';
