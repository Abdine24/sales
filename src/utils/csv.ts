import { aujourdhui } from './dates';

type Cellule = string | number | null | undefined;

// Un texte qui commence par =, +, - ou @ serait exécuté comme une formule par Excel : un nom de
// client ne doit pas pouvoir le faire. Les nombres restent des nombres, avec la virgule française.
const cellule = (valeur: Cellule) => {
  if (typeof valeur === 'number') return String(valeur).replace('.', ',');
  const texte = String(valeur ?? '');
  return `"${(/^[=+\-@\t\r]/.test(texte) ? `'${texte}` : texte).replace(/"/g, '""')}"`;
};

/** Télécharge un tableau lisible directement par Excel en français (point-virgule, accents). */
export function telechargerCsv(nom: string, entetes: string[], lignes: Cellule[][]) {
  const contenu = [entetes, ...lignes].map((l) => l.map(cellule).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', contenu], { type: 'text/csv;charset=utf-8' }));
  const lien = document.createElement('a');
  lien.href = url;
  lien.download = `${nom} ${aujourdhui()}.csv`;
  lien.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
