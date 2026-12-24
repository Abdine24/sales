// Milliers séparés par une espace insécable normale : l'espace fine du français colle les chiffres
// d'Inter en petite taille, et « 12 500 » se lit alors « 12500 ».
const lisible = (value: number, options?: Intl.NumberFormatOptions) => value.toLocaleString('fr-FR', options).replace(/\u202f/g, '\u00a0');

export const formatCfa = (value: number) => `${lisible(Math.round(value || 0))}\u00a0F`;

// Format compact pour les axes de graphiques : 1 500 -> "1,5 k F", 2 400 000 -> "2,4 M F"
export const formatCfaCompact = (value: number) => {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${lisible(value / 1_000_000, { maximumFractionDigits: 1 })} M F`;
  if (abs >= 1_000) return `${lisible(value / 1_000, { maximumFractionDigits: 1 })} k F`;
  return `${lisible(Math.round(value || 0))} F`;
};

// Parse une saisie utilisateur en nombre, en tolérant la virgule décimale (locale FR) et les espaces
export const parseAmount = (raw: string): number => {
  if (typeof raw !== 'string') return Number(raw) || 0;
  const normalized = raw.replace(/\s/g, '').replace(',', '.');
  const value = parseFloat(normalized);
  return Number.isFinite(value) ? value : 0;
};
