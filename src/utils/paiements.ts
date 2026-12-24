export type ModePaiement = 'especes' | 'mobile_money' | 'virement';

export const MODES_PAIEMENT: Record<ModePaiement, string> = {
  especes: 'Espèces',
  mobile_money: 'Mobile money',
  virement: 'Virement',
};

export const nomMode = (mode?: string | null) => MODES_PAIEMENT[mode as ModePaiement] ?? mode ?? '';

export const OPTIONS_PAIEMENT = (Object.keys(MODES_PAIEMENT) as ModePaiement[]).map((valeur) => ({ valeur, libelle: MODES_PAIEMENT[valeur] }));
