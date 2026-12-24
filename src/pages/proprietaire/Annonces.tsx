import React, { useState } from 'react';
import { ownerGet, ownerPost } from '../../services/ownerApi';
import { ApiError } from '../../services/api';
import { Button } from '../../components/ui/Button';
import { CHAMP, Champ } from '../../components/ui/Champ';
import { useDialog } from '../../components/ui/DialogProvider';
import { EtatVide } from '../../components/ui/EtatVide';
import { Ligne, Liste } from '../../components/ui/Liste';
import { dateHeure } from '../../utils/dates';
import type { Annonce, Boutique } from './types';

interface AnnoncesProps {
  annonces: Annonce[];
  boutiques: Boutique[];
  onChange: (annonces: Annonce[]) => void;
}

export const Annonces: React.FC<AnnoncesProps> = ({ annonces, boutiques, onChange }) => {
  const { alert, confirm, toast } = useDialog();
  const [cible, setCible] = useState('all');
  const [message, setMessage] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const actives = boutiques.filter((b) => b.status === 'active');

  const envoyer = async (event: React.FormEvent) => {
    event.preventDefault();
    const nom = actives.find((b) => b.id === cible)?.nom;
    if (!(await confirm({
      title: 'Envoyer cette annonce ?',
      message: nom ? `Elle sera visible par l'administrateur de ${nom}.` : `Elle sera visible par les administrateurs de ${actives.length} ${actives.length > 1 ? 'boutiques' : 'boutique'}.`,
      confirmLabel: 'Envoyer',
    }))) return;
    setEnvoi(true);
    try {
      const { sent, failed } = await ownerPost<{ sent: number; failed: number }>('/plateforme/annonce', { target: cible, message: message.trim() });
      setMessage('');
      toast(`Annonce envoyée à ${sent} ${sent > 1 ? 'boutiques' : 'boutique'}${failed ? `, ${failed} en échec` : ''}.`, failed ? 'error' : 'success');
      onChange(await ownerGet<Annonce[]>('/plateforme/annonces').catch(() => annonces));
    } catch (err) {
      await alert(err instanceof ApiError ? err.message : "L'annonce n'a pas pu être envoyée.");
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <>
      <form onSubmit={envoyer} className="-mx-4 space-y-5 border-y border-line bg-surface p-4 md:mx-0 md:rounded-xl md:border md:p-5">
        <Champ label="Destinataires">
          {(id) => (
            <select id={id} value={cible} onChange={(e) => setCible(e.target.value)} className={CHAMP}>
              <option value="all">Toutes les boutiques actives</option>
              {actives.map((b) => <option key={b.id} value={b.id}>{b.nom}</option>)}
            </select>
          )}
        </Champ>
        <Champ label="Message" aide="Les administrateurs le reçoivent dans leurs notifications.">
          {(id) => <textarea id={id} rows={4} value={message} onChange={(e) => setMessage(e.target.value)} className={`${CHAMP} !h-auto py-3`} />}
        </Champ>
        <Button type="submit" size="lg" className="w-full md:w-auto" loading={envoi} disabled={!message.trim()}>Envoyer l'annonce</Button>
      </form>

      <h2 className="text-base font-semibold text-ink">Annonces envoyées</h2>
      {annonces.length === 0 ? (
        <EtatVide titre="Aucune annonce envoyée" />
      ) : (
        <Liste>
          {annonces.map((a) => (
            <Ligne
              key={a.id}
              titre={<span className="whitespace-pre-line font-normal">{a.message}</span>}
              detail={`${dateHeure(a.created_at)} · ${a.target_label}${a.failed_count ? ` · ${a.failed_count} en échec` : ''}`}
            />
          ))}
        </Liste>
      )}
    </>
  );
};
