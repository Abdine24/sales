import type { AppSettings, Reglement, Vente } from '../db/db';
import inter400 from '../assets/fonts/inter-pdf-400.ttf?url';
import inter600 from '../assets/fonts/inter-pdf-600.ttf?url';
import { formatCfa } from './currency';
import { nomMode } from './paiements';

export interface InvoiceItem {
  nom: string;
  variante?: string;
  quantite: number;
  unite?: string | null;
  prix_unitaire: number;
}

export interface GenerateInvoicePdfParams {
  vente: Vente;
  lignes: InvoiceItem[];
  clientNom?: string;
  clientTelephone?: string;
  clientAdresse?: string;
  settings?: AppSettings | null;
  autoDownload?: boolean;
}

// Déclenche le téléchargement d'un Blob PDF — équivalent de jsPDF's doc.save(), pour le chemin
// qui ne passe plus par jsPDF (le PDF vient déjà tout fait du serveur, voir plus bas).
function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  // Laisse le navigateur démarrer le téléchargement avant de libérer l'URL.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Message unique pour le cas "aucun modèle" — affiché tel quel à l'utilisateur par les pages
// Caisse / Ventes / Clients. Il n'existe plus de design de facture intégré à l'application :
// une facture A4 vient TOUJOURS d'un modèle ajouté depuis la Console Propriétaire.
export const AUCUN_MODELE_MESSAGE =
  "Aucun modèle de facture n'est configuré pour cette boutique. " +
  "Choisis-en un dans Paramètres, rubrique Reçus et factures.";

// Récupère le PDF de la facture, rendu CÔTÉ SERVEUR par Puppeteer/Chromium à partir du modèle
// choisi (voir server/src/routes/factures.js) : texte vectoriel réel, pagination native,
// numérotation légale. Lève une erreur explicite si aucun modèle n'est choisi — il n'y a plus
// de repli sur un design intégré, par choix : seuls les modèles ajoutés par le propriétaire
// peuvent produire une facture.
async function fetchFacturePdf(params: GenerateInvoicePdfParams): Promise<Blob> {
  const templateId = params.settings?.receipt_template_id;
  if (!templateId || !params.vente.id) {
    throw new Error(AUCUN_MODELE_MESSAGE);
  }
  const { apiGetBlob } = await import('../services/api');
  const query = params.clientTelephone ? `?telephone=${encodeURIComponent(params.clientTelephone)}` : '';
  return apiGetBlob(`/factures/${params.vente.id}.pdf${query}`);
}

// Point d'entrée unique pour télécharger une facture/reçu de vente. Lève en cas d'échec (aucun
// modèle, modèle supprimé, API injoignable) : l'appelant doit afficher le message, pas produire
// silencieusement un document différent de celui attendu.
export async function generateReceiptPdf(params: GenerateInvoicePdfParams): Promise<void> {
  const blob = await fetchFacturePdf(params);
  if (params.autoDownload !== false) {
    downloadBlob(blob, `Facture-${params.vente.id.substring(0, 8)}.pdf`);
  }
}

// Envoie un Blob PDF directement à la boîte de dialogue d'impression, sans téléchargement ni
// nouvel onglet : le PDF est chargé dans une iframe cachée, dont on déclenche l'impression.
// C'est le seul moyen d'imprimer un VRAI PDF (celui du modèle, rendu par Chromium côté serveur)
// plutôt que de laisser le navigateur ré-imprimer du HTML avec ses propres marges et sa propre
// pagination. L'iframe est retirée après coup, une fois la boîte de dialogue refermée.
function printBlob(blob: Blob): Promise<boolean> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.src = url;

    const cleanup = () => {
      // Le retrait est différé : arracher l'iframe pendant que la boîte de dialogue est encore
      // ouverte annule l'impression dans Chrome.
      setTimeout(() => {
        iframe.remove();
        URL.revokeObjectURL(url);
      }, 60_000);
    };

    iframe.onload = () => {
      try {
        const win = iframe.contentWindow;
        if (!win) throw new Error('iframe sans contentWindow');
        win.focus();
        win.print();
        cleanup();
        resolve(true);
      } catch (err) {
        // Certains contextes (visionneuse PDF intégrée verrouillée, politique de sécurité)
        // refusent print() sur l'iframe. Plutôt que d'échouer en silence, on ouvre le PDF dans
        // un onglet : l'utilisateur garde le bon document, il lui reste juste Ctrl+P à faire.
        console.warn("Impression directe de l'iframe refusée, ouverture dans un onglet :", err);
        iframe.remove();
        window.open(url, '_blank');
        resolve(true);
      }
    };

    iframe.onerror = () => {
      iframe.remove();
      URL.revokeObjectURL(url);
      resolve(false);
    };

    document.body.appendChild(iframe);
  });
}

/**
 * Imprime la facture A4 — en envoyant à l'imprimante EXACTEMENT le document que produit
 * "Télécharger la facture A4", jamais un rendu différent.
 *
 * C'est tout l'enjeu de cette fonction : imprimer via `window.print()` ferait ré-imprimer au
 * navigateur le HTML du composant ReceiptPrint (le ticket rouleau 80/58mm, juste étiré en A4 par
 * le CSS), avec ses propres marges, sa propre pagination et un pied de page qui ne tombe pas en
 * bas de la feuille. D'où deux documents différents pour le même bouton "A4".
 *
 * Lève la même erreur que le téléchargement quand aucun modèle n'est configuré : les deux
 * boutons réussissent ou échouent ensemble, pour le même document.
 */
export async function printReceiptA4(params: GenerateInvoicePdfParams): Promise<boolean> {
  const blob = await fetchFacturePdf(params);
  return printBlob(blob);
}

export interface RecuReglementParams {
  reglement: Reglement;
  clientTelephone?: string;
  settings?: AppSettings | null;
}

export const referenceReglement = (r: Pick<Reglement, 'id'>) => `REG-${String(r.id ?? 0).padStart(5, '0')}`;

export const nomFichierReglement = (r: Reglement) => `${referenceReglement(r)} ${(r.client_nom || 'Client').replace(/[\\/:*?"<>|]+/g, ' ')}.pdf`;

const enBase64 = async (url: string) => {
  const octets = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let binaire = '';
  for (let i = 0; i < octets.length; i += 8192) binaire += String.fromCharCode(...octets.subarray(i, i + 8192));
  return btoa(binaire);
};

/** Reçu A4 d'un règlement de dette ou d'un remboursement, dans la police de l'application. */
export async function creerRecuReglement({ reglement: r, clientTelephone, settings }: RecuReglementParams) {
  const [{ default: JsPdf }, normal, gras] = await Promise.all([import('jspdf'), enBase64(inter400), enBase64(inter600)]);
  const doc = new JsPdf({ unit: 'mm', format: 'a4' });
  doc.addFileToVFS('Inter-400.ttf', normal);
  doc.addFont('Inter-400.ttf', 'Inter', 'normal');
  doc.addFileToVFS('Inter-600.ttf', gras);
  doc.addFont('Inter-600.ttf', 'Inter', 'bold');

  const GAUCHE = 20;
  const DROITE = 190;
  // L'espace fine des milliers n'existe pas dans la police embarquée.
  const propre = (texte: string) => texte.replace(/[\u202f\u2009]/g, '\u00a0');
  const ecrire = (texte: string, x: number, y: number, { taille = 10, gras: g = false, gris = false, droite = false, largeur = 0 } = {}) => {
    doc.setFont('Inter', g ? 'bold' : 'normal');
    doc.setFontSize(taille);
    doc.setTextColor(gris ? 95 : 23);
    const lignes: string[] = largeur ? doc.splitTextToSize(propre(texte), largeur) : [propre(texte)];
    doc.text(lignes, x, y, { align: droite ? 'right' : 'left' });
    return y + lignes.length * taille * 0.45;
  };
  const trait = (y: number) => {
    doc.setDrawColor(215);
    doc.setLineWidth(0.2);
    doc.line(GAUCHE, y, DROITE, y);
  };

  const retour = r.type === 'remboursement_retour';
  const boutique = settings?.nom_site || 'Boutique';
  let y = ecrire(boutique, GAUCHE, 26, { taille: 16, gras: true, largeur: 95 });
  const coordonnees = [settings?.localite, settings?.telephone && `Tél. ${settings.telephone}`, settings?.ifu && `IFU ${settings.ifu}`, settings?.rrcm && `RCCM ${settings.rrcm}`];
  coordonnees.filter(Boolean).forEach((ligne) => (y = ecrire(String(ligne), GAUCHE, y + 0.8, { gris: true, taille: 9.5, largeur: 95 })));
  ecrire(retour ? 'Reçu de remboursement' : 'Reçu de règlement', DROITE, 26, { taille: 13, gras: true, droite: true });
  ecrire(referenceReglement(r), DROITE, 32, { gris: true, droite: true });
  ecrire(new Date(r.date).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }), DROITE, 37.5, { gris: true, droite: true });

  y = Math.max(y, 40) + 8;
  trait(y);
  ecrire('Client', GAUCHE, y + 9, { gris: true });
  ecrire([r.client_nom, clientTelephone].filter(Boolean).join(', '), DROITE, y + 9, { gras: true, droite: true });
  y += 15;
  trait(y);
  ecrire(retour ? 'Montant déduit' : 'Montant reçu', GAUCHE, y + 13, { taille: 11 });
  ecrire(formatCfa(r.montant), DROITE, y + 14, { taille: 20, gras: true, droite: true });
  y += 22;
  trait(y);

  const details: [string, string][] = [];
  if (!retour) details.push(['Mode de paiement', nomMode(r.mode_paiement)]);
  if (r.dette_avant != null) details.push(['Dette avant', formatCfa(r.dette_avant)]);
  if (r.dette_apres != null) details.push(['Reste dû', formatCfa(r.dette_apres)]);
  if (r.vendeur_nom) details.push([retour ? 'Enregistré par' : 'Reçu par', r.vendeur_nom]);
  y += 9;
  details.forEach(([libelle, valeur]) => {
    ecrire(libelle, GAUCHE, y, { gris: true });
    ecrire(valeur, DROITE, y, { droite: true, gras: libelle === 'Reste dû' });
    y += 7.5;
  });
  if (r.note) y = ecrire(r.note, GAUCHE, y + 2, { gris: true, largeur: DROITE - GAUCHE });

  if (settings?.ticket_footer_message) ecrire(settings.ticket_footer_message, GAUCHE, 280, { gris: true, taille: 9 });
  return doc;
}

export async function telechargerRecuReglement(params: RecuReglementParams) {
  (await creerRecuReglement(params)).save(nomFichierReglement(params.reglement));
}

export async function imprimerRecuReglement(params: RecuReglementParams) {
  return printBlob((await creerRecuReglement(params)).output('blob'));
}
