import React, { useEffect, useState } from 'react';
import type { Client, LigneVente, ModeRemboursement, MotifRetour, Reglement, Retour, Vente } from '../../db/db';
import { apiGet, apiPost, ApiError } from '../../services/api';
import { useDernier } from '../../hooks/useDernier';
import { Button } from '../../components/ui/Button';
import { CHAMP, Champ, Choix } from '../../components/ui/Champ';
import { ChampQuantite } from '../../components/ui/ChampQuantite';
import { Modal } from '../../components/ui/Modal';
import { formatCfa } from '../../utils/currency';
import { OPTIONS_PAIEMENT } from '../../utils/paiements';
import { lignesRendables, montantRetour } from '../../utils/retours';
import { erreurQuantite, formatQuantite, parseQuantite, quantiteEnTexte } from '../../utils/unites';

export const MOTIFS_RETOUR: Record<MotifRetour, string> = {
  client_insatisfait: 'Ne convient pas',
  defectueux: 'Article défectueux',
  erreur_caisse: 'Erreur de caisse',
  autre: 'Autre',
};

interface FeuilleRetourProps {
  vente: Vente | null;
  lignes: LigneVente[];
  retours: Retour[];
  client?: Client;
  activeZoneId: number | null;
  onClose: () => void;
  onEnregistre: (message: string) => Promise<void> | void;
}

export const FeuilleRetour: React.FC<FeuilleRetourProps> = ({ vente, ...props }) => {
  const affichee = useDernier(vente);
  return (
    <Modal isOpen={vente !== null} onClose={props.onClose} title="Retour d'articles" maxWidth="sm">
      {affichee && <Formulaire key={affichee.id} vente={affichee} {...props} />}
    </Modal>
  );
};

const Formulaire: React.FC<Omit<FeuilleRetourProps, 'vente' | 'onClose'> & { vente: Vente }> = ({
  vente, lignes: toutes, retours: tousRetours, client, activeZoneId, onEnregistre,
}) => {
  const lignes = toutes.filter((l) => l.vente_id === vente.id);
  const retours = tousRetours.filter((r) => r.vente_id === vente.id);
  const rendables = lignesRendables(lignes, retours).filter((r) => r.restant > 0);

  // Un seul article acheté : c'est forcément lui qui revient.
  const [saisies, setSaisies] = useState<Record<string, string>>(() =>
    rendables.length === 1 ? { [rendables[0].cle]: quantiteEnTexte(rendables[0].restant) } : {}
  );
  const [motif, setMotif] = useState<MotifRetour>('client_insatisfait');
  const [mode, setMode] = useState<ModeRemboursement>('especes');
  const [note, setNote] = useState('');
  const [dejaDeduit, setDejaDeduit] = useState(0);
  const [erreur, setErreur] = useState('');
  const [envoi, setEnvoi] = useState(false);

  // Une vente à crédit : le retour baisse d'abord la dette. On relit ce qui en a déjà été déduit.
  const dette = client?.total_dette ?? 0;
  const surDette = vente.reste_a_payer > 0 && dette > 0;
  useEffect(() => {
    if (!surDette || !client?.id) return;
    apiGet<Reglement[]>(`/reglements?client_id=${client.id}`)
      .then((r) =>
        setDejaDeduit(
          r.filter((x) => x.vente_id === vente.id && x.type === 'remboursement_retour').reduce((s, x) => s + ((x.dette_avant ?? 0) - (x.dette_apres ?? 0)), 0)
        )
      )
      .catch(() => {});
  }, [surDette, client?.id, vente.id]);

  const quantites = Object.fromEntries(rendables.map((r) => [r.cle, (saisies[r.cle] ?? '').trim() ? parseQuantite(saisies[r.cle]) : 0]));
  const fautes = Object.fromEntries(
    rendables.map((r) => {
      const q = quantites[r.cle];
      if (q === 0) return [r.cle, null];
      return [r.cle, erreurQuantite(q, r.ligne.unite) ?? (q > r.restant ? `${formatQuantite(r.restant, r.ligne.unite)} au maximum.` : null)];
    })
  );
  const valide = Object.values(fautes).every((f) => !f) && Object.values(quantites).some((q) => q > 0);
  const montant = valide ? montantRetour(vente, lignes, retours, quantites) : 0;
  const deduction = surDette ? Math.min(montant, Math.max(0, vente.reste_a_payer - dejaDeduit), dette) : 0;
  const aRendre = montant - deduction;

  const enregistrer = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!valide) return;
    setErreur('');
    setEnvoi(true);
    try {
      await apiPost('/retours', {
        vente_id: vente.id,
        lignes: rendables.filter((r) => quantites[r.cle] > 0).map((r) => ({ produit_id: r.ligne.produit_id, variant_id: r.ligne.variant_id, quantite: quantites[r.cle] })),
        mode_remboursement: mode,
        motif,
        motif_label: MOTIFS_RETOUR[motif],
        commentaire: note.trim() || undefined,
        zone_id: vente.zone_id ?? activeZoneId,
      });
      await onEnregistre(aRendre > 0 ? `Retour enregistré : rends ${formatCfa(aRendre)} au client.` : 'Retour enregistré.');
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : "Le retour n'a pas pu être enregistré.");
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <form onSubmit={enregistrer} noValidate className="space-y-5">
      <div className="space-y-4">
        {rendables.map((r) => (
          <Champ
            key={r.cle}
            label={`${r.ligne.produit_nom}${r.ligne.variante ? ` · ${r.ligne.variante}` : ''}`}
            erreur={fautes[r.cle]}
            aide={`${formatQuantite(r.restant, r.ligne.unite)} ${r.dejaRendu > 0 ? 'encore à rendre' : 'au maximum'}, à ${formatCfa(r.ligne.prix_unitaire)}`}
          >
            {(id) => (
              <ChampQuantite id={id} unite={r.ligne.unite} valeur={saisies[r.cle] ?? '0'} max={r.restant} raccourcis={false} onChange={(v) => setSaisies((s) => ({ ...s, [r.cle]: v }))} />
            )}
          </Champ>
        ))}
      </div>

      <Champ label="Raison">
        {(id) => (
          <select id={id} value={motif} onChange={(e) => setMotif(e.target.value as MotifRetour)} className={CHAMP}>
            {(Object.keys(MOTIFS_RETOUR) as MotifRetour[]).map((m) => <option key={m} value={m}>{MOTIFS_RETOUR[m]}</option>)}
          </select>
        )}
      </Champ>
      <Champ label="Note" facultatif>
        {(id) => <input id={id} type="text" value={note} onChange={(e) => setNote(e.target.value)} className={CHAMP} />}
      </Champ>

      {deduction > 0 && (
        <div className="flex justify-between gap-4 text-base text-ink md:text-sm">
          <span className="text-ink-muted">Retiré de la dette de {client?.nom}</span>
          <span className="font-semibold">{formatCfa(deduction)}</span>
        </div>
      )}
      {(aRendre > 0 || !valide) && (
        <>
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-base text-ink-muted">À rendre au client</span>
            <span className="text-2xl font-semibold text-ink">{formatCfa(aRendre)}</span>
          </div>
          {valide && <Choix label="Mode de remboursement" valeur={mode} onChange={setMode} options={OPTIONS_PAIEMENT} />}
        </>
      )}

      {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
      <Button type="submit" size="lg" className="w-full" loading={envoi} disabled={!valide}>Enregistrer le retour</Button>
      <p className="text-center text-sm text-ink-muted">Les articles rendus reviennent dans le stock.</p>
    </form>
  );
};
