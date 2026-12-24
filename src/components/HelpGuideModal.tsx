import React from 'react';
import { Modal } from './ui/Modal';

const ETAPES = [
  { titre: 'Créer la boutique', texte: "Donne-lui un nom : elle reçoit sa propre adresse, par exemple taboutique.azanga.tech. C'est ce lien que ton équipe ouvrira." },
  { titre: 'Choisir comment tu vends', texte: 'À la pièce, au kilo, au litre ou au mètre. Tu peux en choisir plusieurs, et changer plus tard dans Paramètres.' },
  { titre: 'Ajouter les produits', texte: "Dans Stock, écris le nom du produit et la quantité que tu as. Le prix de vente n'est pas demandé ici." },
  { titre: 'Vendre', texte: 'Dans Caisse, touche un produit, écris la quantité et le prix, puis encaisse. Le stock se met à jour tout seul.' },
  { titre: 'Vendre à crédit', texte: "Si le client ne paie pas tout, choisis son nom : la somme restante s'ajoute à sa dette dans Clients." },
  { titre: "Ajouter l'équipe", texte: "Dans Personnel, crée un compte par employé et choisis son mot de passe. Un caissier voit la caisse, les ventes et les clients." },
];

export const HelpGuideModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => (
  <Modal isOpen={isOpen} onClose={onClose} title="Comment ça marche" maxWidth="lg">
    <ol className="space-y-5">
      {ETAPES.map((etape, i) => (
        <li key={etape.titre} className="flex gap-3">
          <span className="w-5 shrink-0 text-base font-semibold text-ink-muted">{i + 1}.</span>
          <div>
            <h3 className="text-base font-semibold text-ink">{etape.titre}</h3>
            <p className="mt-0.5 text-base text-ink-muted sm:text-sm">{etape.texte}</p>
          </div>
        </li>
      ))}
    </ol>
  </Modal>
);
