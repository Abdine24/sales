// Dates au format AAAA-MM-JJ, toujours dans le fuseau de l'appareil.
export const versYMD = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const aujourdhui = () => versYMD(new Date());

export interface Periode {
  debut: string;
  fin: string;
}

const il_y_a = (jours: number) => {
  const d = new Date();
  d.setDate(d.getDate() - jours);
  return versYMD(d);
};

export const PERIODES: { id: string; libelle: string; calcul: () => Periode }[] = [
  { id: 'jour', libelle: "Aujourd'hui", calcul: () => ({ debut: aujourdhui(), fin: aujourdhui() }) },
  { id: 'hier', libelle: 'Hier', calcul: () => ({ debut: il_y_a(1), fin: il_y_a(1) }) },
  { id: '7j', libelle: '7 derniers jours', calcul: () => ({ debut: il_y_a(6), fin: aujourdhui() }) },
  { id: '30j', libelle: '30 derniers jours', calcul: () => ({ debut: il_y_a(29), fin: aujourdhui() }) },
  {
    id: 'mois',
    libelle: 'Ce mois-ci',
    calcul: () => {
      const n = new Date();
      return { debut: versYMD(new Date(n.getFullYear(), n.getMonth(), 1)), fin: aujourdhui() };
    },
  },
  {
    id: 'mois-dernier',
    libelle: 'Le mois dernier',
    calcul: () => {
      const n = new Date();
      return { debut: versYMD(new Date(n.getFullYear(), n.getMonth() - 1, 1)), fin: versYMD(new Date(n.getFullYear(), n.getMonth(), 0)) };
    },
  },
  { id: 'annee', libelle: 'Cette année', calcul: () => ({ debut: `${new Date().getFullYear()}-01-01`, fin: aujourdhui() }) },
  { id: 'tout', libelle: 'Depuis le début', calcul: () => ({ debut: '2020-01-01', fin: aujourdhui() }) },
];

const jourCourt = (ymd: string) =>
  new Date(`${ymd}T12:00:00`).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    ...(ymd.slice(0, 4) === String(new Date().getFullYear()) ? {} : { year: 'numeric' }),
  });

/** « Aujourd'hui », « 7 derniers jours » ou « 3 janv. au 12 janv. ». */
export const nomPeriode = (debut: string, fin: string): string => {
  const connue = PERIODES.find((p) => {
    const c = p.calcul();
    return c.debut === debut && c.fin === fin;
  });
  if (connue) return connue.libelle;
  return debut === fin ? jourCourt(debut) : `${jourCourt(debut)} au ${jourCourt(fin)}`;
};

export const dateHeure = (iso: string | Date) =>
  new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export const dateLongue = (iso: string | Date) =>
  new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

export const heure = (iso: string | Date) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** Titre d'un groupe de lignes : « Aujourd'hui », « Hier », « lundi 3 mars ». */
export const nomJour = (ymd: string): string => {
  if (ymd === aujourdhui()) return "Aujourd'hui";
  if (ymd === il_y_a(1)) return 'Hier';
  const texte = new Date(`${ymd}T12:00:00`).toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(ymd.slice(0, 4) === String(new Date().getFullYear()) ? {} : { year: 'numeric' }),
  });
  return texte.charAt(0).toUpperCase() + texte.slice(1);
};
