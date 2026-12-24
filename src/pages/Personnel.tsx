import React, { useCallback, useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import type { Personnel as Membre, PersonnelRole, Zone } from '../db/db';
import { apiGet, apiPost, apiPut, ApiError } from '../services/api';
import { roleLabel } from '../services/localAuth';
import { Avatar } from '../components/layout/Compte';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { CHAMP, Champ } from '../components/ui/Champ';
import { useDialog } from '../components/ui/DialogProvider';
import { Ligne, Liste } from '../components/ui/Liste';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { PageSkeleton } from '../components/ui/Skeleton';

const ROLES: { id: PersonnelRole; aide: string }[] = [
  { id: 'caissier', aide: 'Caisse, ventes et clients.' },
  { id: 'gerant', aide: 'Comme le caissier, plus le stock et le tableau de bord de son magasin.' },
  { id: 'admin', aide: 'Accès à tout, y compris le personnel et les paramètres.' },
];

type Edition = { id: number | null; nom: string; email: string; motDePasse: string; role: PersonnelRole; zone: number | null };

// C'est l'administrateur qui gère les comptes de son équipe : il choisit le mot de passe et peut le
// changer quand il veut (voir server/src/routes/personnel.js).
export const Personnel: React.FC<{ currentUser: Membre }> = ({ currentUser }) => {
  const { alert, confirm, toast } = useDialog();
  const [equipe, setEquipe] = useState<Membre[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [loading, setLoading] = useState(true);
  const [edition, setEdition] = useState<Edition | null>(null);
  const [motDePasse, setMotDePasse] = useState<{ membre: Membre; valeur: string } | null>(null);
  const [erreur, setErreur] = useState('');
  const [envoi, setEnvoi] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [p, z] = await Promise.all([apiGet<Membre[]>('/personnel'), apiGet<Zone[]>('/zones')]);
      setEquipe([...p].sort((a, b) => Number(b.actif) - Number(a.actif) || a.nom.localeCompare(b.nom, 'fr')));
      setZones(z);
    } catch (err) {
      await alert(err instanceof ApiError ? err.message : "Impossible de charger l'équipe.");
    } finally {
      setLoading(false);
    }
  }, [alert]);

  useEffect(() => {
    reload();
  }, [reload]);

  const ouvrir = (membre?: Membre) => {
    setErreur('');
    setEdition({
      id: membre?.id ?? null,
      nom: membre?.nom ?? '',
      email: membre?.email ?? '',
      motDePasse: '',
      role: membre?.role ?? 'caissier',
      zone: membre?.zone_id ?? (zones.length === 1 ? zones[0].id! : null),
    });
  };
  const membre = equipe.find((m) => m.id === edition?.id) ?? null;
  // Seul le propriétaire peut modifier son propre compte (le serveur le vérifie aussi).
  const verrouille = Boolean(membre?.principal && membre.id !== currentUser.id);

  const envoyer = async (action: () => Promise<unknown>, fini: () => void) => {
    setErreur('');
    setEnvoi(true);
    try {
      await action();
      fini();
      await reload();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : "L'enregistrement a échoué. Réessaie.");
    } finally {
      setEnvoi(false);
    }
  };

  const enregistrer = (event: React.FormEvent) => {
    event.preventDefault();
    if (!edition) return;
    if (edition.role === 'gerant' && zones.length > 0 && !edition.zone) return setErreur('Choisis le magasin du gérant.');
    if (!edition.id && edition.motDePasse.length < 6) return setErreur('Le mot de passe doit contenir au moins 6 caractères.');
    const donnees = { nom: edition.nom.trim(), role: membre?.principal ? 'admin' : edition.role, zone_id: membre?.principal ? null : edition.zone };
    envoyer(
      () =>
        edition.id
          ? apiPut(`/personnel/${edition.id}`, donnees)
          : apiPost('/personnel', { ...donnees, email: edition.email.trim().toLowerCase(), password: edition.motDePasse }),
      () => {
        toast(edition.id ? 'Modifications enregistrées.' : `Compte créé. Donne à ${donnees.nom} son adresse e-mail et son mot de passe.`);
        setEdition(null);
      }
    );
  };

  const changerMotDePasse = (event: React.FormEvent) => {
    event.preventDefault();
    if (!motDePasse) return;
    if (motDePasse.valeur.length < 6) return setErreur('Le mot de passe doit contenir au moins 6 caractères.');
    envoyer(
      () => apiPut(`/personnel/${motDePasse.membre.id}/mot-de-passe`, { password: motDePasse.valeur }),
      () => {
        toast(`Mot de passe de ${motDePasse.membre.nom} changé.`);
        setMotDePasse(null);
      }
    );
  };

  const basculerActif = async () => {
    if (!membre) return;
    if (
      membre.actif &&
      !(await confirm({
        title: `Bloquer ${membre.nom} ?`,
        message: 'Cette personne ne pourra plus se connecter. Ses ventes restent enregistrées.',
        danger: true,
        confirmLabel: 'Bloquer',
      }))
    )
      return;
    envoyer(() => apiPut(`/personnel/${membre.id}`, { actif: !membre.actif }), () => setEdition(null));
  };

  if (loading) return <PageSkeleton variant="list" />;

  return (
    <>
      <PageHeader titre="Personnel" action={{ label: 'Ajouter une personne', icon: UserPlus, onClick: () => ouvrir() }} />
      <Liste>
        {equipe.map((m) => (
          <Ligne
            key={m.id}
            avant={<Avatar nom={m.nom} className="h-10 w-10 text-sm" />}
            titre={m.nom}
            detail={
              <>
                {m.principal ? 'Propriétaire' : roleLabel(m.role)}
                {m.zone_id && zones.length > 1 ? ` · ${zones.find((z) => z.id === m.zone_id)?.nom ?? ''}` : ''}
              </>
            }
            valeur={!m.actif && <Badge variant="red">Bloqué</Badge>}
            onClick={() => ouvrir(m)}
          />
        ))}
      </Liste>

      <Modal isOpen={edition !== null} onClose={() => setEdition(null)} title={edition?.id ? membre?.nom ?? '' : 'Ajouter une personne'} maxWidth="sm">
        {edition && (
          <form onSubmit={enregistrer} className="space-y-5">
            {verrouille && <p className="text-base text-ink-muted">Seul le propriétaire peut modifier son compte.</p>}
            <Champ label="Nom">
              {(id) => (
                <input id={id} required disabled={verrouille} autoComplete="off" value={edition.nom} onChange={(e) => setEdition({ ...edition, nom: e.target.value })} className={CHAMP} />
              )}
            </Champ>
            <Champ label="Adresse e-mail" aide={edition.id ? "C'est l'adresse de connexion, elle ne change pas." : 'Elle servira à se connecter.'}>
              {(id) => (
                <input
                  id={id}
                  required
                  type="email"
                  disabled={edition.id !== null}
                  autoComplete="off"
                  autoCapitalize="none"
                  value={edition.email}
                  onChange={(e) => setEdition({ ...edition, email: e.target.value })}
                  className={CHAMP}
                />
              )}
            </Champ>
            {!edition.id && (
              <Champ label="Mot de passe" aide="Au moins 6 caractères. Tu pourras le changer.">
                {(id) => (
                  <input
                    id={id}
                    required
                    type="text"
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={edition.motDePasse}
                    onChange={(e) => setEdition({ ...edition, motDePasse: e.target.value })}
                    className={CHAMP}
                  />
                )}
              </Champ>
            )}
            {!membre?.principal && (
              <>
                <Champ label="Rôle" aide={ROLES.find((r) => r.id === edition.role)?.aide}>
                  {(id) => (
                    <select id={id} value={edition.role} onChange={(e) => setEdition({ ...edition, role: e.target.value as PersonnelRole })} className={CHAMP}>
                      {ROLES.map((r) => <option key={r.id} value={r.id}>{roleLabel(r.id)}</option>)}
                    </select>
                  )}
                </Champ>
                {zones.length > 1 && (
                  <Champ label="Magasin" facultatif={edition.role !== 'gerant'}>
                    {(id) => (
                      <select id={id} value={edition.zone ?? ''} onChange={(e) => setEdition({ ...edition, zone: e.target.value ? Number(e.target.value) : null })} className={CHAMP}>
                        <option value="">{edition.role === 'gerant' ? 'Choisir' : 'Tous les magasins'}</option>
                        {zones.map((z) => <option key={z.id} value={z.id}>{z.nom}</option>)}
                      </select>
                    )}
                  </Champ>
                )}
              </>
            )}
            {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
            {!verrouille && <Button type="submit" size="lg" className="w-full" loading={envoi}>{edition.id ? 'Enregistrer' : 'Créer le compte'}</Button>}
            {membre && !verrouille && (
              <div className="flex gap-3 [&>button]:flex-1">
                <Button
                  variant="secondary"
                  type="button"
                  onClick={() => {
                    setErreur('');
                    setEdition(null);
                    setMotDePasse({ membre, valeur: '' });
                  }}
                >
                  Changer le mot de passe
                </Button>
                {!membre.principal && membre.id !== currentUser.id && (
                  <Button variant="secondary" type="button" className={membre.actif ? '!text-danger' : ''} onClick={basculerActif}>
                    {membre.actif ? 'Bloquer' : 'Débloquer'}
                  </Button>
                )}
              </div>
            )}
          </form>
        )}
      </Modal>

      <Modal isOpen={motDePasse !== null} onClose={() => setMotDePasse(null)} title="Changer le mot de passe" maxWidth="sm">
        {motDePasse && (
          <form onSubmit={changerMotDePasse} className="space-y-5">
            <Champ label={`Nouveau mot de passe de ${motDePasse.membre.nom}`} aide="Au moins 6 caractères." erreur={erreur || null}>
              {(id) => (
                <input
                  id={id}
                  required
                  data-focus-initial
                  type="text"
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={motDePasse.valeur}
                  onChange={(e) => setMotDePasse({ ...motDePasse, valeur: e.target.value })}
                  className={CHAMP}
                />
              )}
            </Champ>
            <Button type="submit" size="lg" className="w-full" loading={envoi}>Enregistrer</Button>
          </form>
        )}
      </Modal>
    </>
  );
};
