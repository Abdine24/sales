import type { AppSettings, Vente } from '../db/db';
import { formatCfa } from './currency';
import { formatQuantite, montantLigne, uniteDe } from './unites';
import { nomMode } from './paiements';
import { creerRecuReglement, generateReceiptPdf, nomFichierReglement, referenceReglement, type InvoiceItem, type RecuReglementParams } from './pdfInvoice';

/**
 * Nettoie et formate un numéro de téléphone pour WhatsApp
 */
export function cleanPhoneNumber(phone: string): string {
  if (!phone) return '';
  // Enlève espaces, tirets, parenthèses, points
  let cleaned = phone.replace(/[\s\-\(\)\.]/g, '');
  if (cleaned.startsWith('+')) {
    cleaned = cleaned.substring(1);
  }
  return cleaned;
}

export interface WhatsAppReceiptParams {
  vente: Vente;
  lignes: InvoiceItem[];
  clientTelephone?: string;
  clientNom?: string;
  settings?: AppSettings | null;
  downloadPdf?: boolean;
}

/**
 * Génère la chaîne formatée des produits et de leurs prix
 */
export function formatProductsList(lignes: InvoiceItem[]): string {
  if (!lignes || lignes.length === 0) return 'Aucun article';

  return lignes
    .map((l) => {
      const varSuffix = l.variante ? ` (${l.variante})` : '';
      const { symbole } = uniteDe(l.unite);
      return `* ${formatQuantite(l.quantite, l.unite)} ${symbole ? 'de ' : 'x '}${l.nom}${varSuffix} : ${formatCfa(montantLigne(l.quantite, l.prix_unitaire))} (${formatCfa(l.prix_unitaire)}${symbole ? `/${symbole}` : " l'unité"})`;
    })
    .join('\n');
}

// Le message par défaut salue différemment selon l'heure de la vente — "Bonsoir" à partir de
// 14h (convention voulue pour ce commerce), "Bonjour" avant.
function greetingFor(date: string | Date): string {
  return new Date(date).getHours() >= 14 ? 'Bonsoir' : 'Bonjour';
}

/**
 * Génère le texte du reçu pour WhatsApp avec support des balises {client}, {produit}, {total}, etc.
 */
export function generateWhatsAppReceiptText({
  vente,
  lignes,
  clientNom,
  settings,
}: WhatsAppReceiptParams): string {
  const storeName = settings?.nom_site || 'Notre Boutique';
  const clientNameDisplay = clientNom?.trim() || vente.client_nom?.trim() || 'cher(e) client(e)';

  const dateStr = new Date(vente.date).toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const ref = (vente.id || '').substring(0, 8).toUpperCase();
  const formattedProducts = formatProductsList(lignes);
  const totalFormatted = formatCfa(vente.total);
  const payeFormatted = formatCfa(vente.montant_paye);
  const remiseFormatted = vente.remise ? formatCfa(vente.remise) : '0 F';
  const resteFormatted = vente.reste_a_payer ? formatCfa(vente.reste_a_payer) : '0 F';

  const userTemplate = settings?.whatsapp_custom_message?.trim();

  // Si l'utilisateur a personnalisé le message avec des balises de template
  if (userTemplate) {
    let customized = userTemplate
      .replace(/\{client\}/gi, clientNameDisplay)
      .replace(/\{boutique\}/gi, storeName)
      .replace(/\{total\}/gi, totalFormatted)
      .replace(/\{remise\}/gi, remiseFormatted)
      .replace(/\{paye\}/gi, payeFormatted)
      .replace(/\{reste\}/gi, resteFormatted)
      .replace(/\{ref\}/gi, `#${ref}`)
      .replace(/\{date\}/gi, dateStr);

    // Si la balise {produit} ou {produits} est présente dans le template
    if (/\{produits?\}/i.test(customized)) {
      customized = customized.replace(/\{produits?\}/gi, formattedProducts);
    } else {
      // Sinon, on concatène proprement les produits et totaux
      customized += `\n\n*Vos articles*\n${formattedProducts}\n\n*Total : ${totalFormatted}*`;
    }

    // Le lien WhatsApp ne peut pas porter de fichier : la facture est envoyée à part.
    if (settings?.receipt_template_id) customized += `

Votre facture PDF suit ce message.`;
    if (settings?.telephone) {
      customized += `\nService client : ${settings.telephone}`;
    }

    return (
      `*FACTURE / REÇU - ${storeName.toUpperCase()}*\n` +
      `Date : ${dateStr} | Réf : #${ref}\n\n` +
      customized
    );
  }

  // Template par défaut — texte brut, sans emoji, salutation adaptée à l'heure de la vente.
  let totalsSection = `━━━━━━━━━━━━━━━━━━━━━\n`;
  totalsSection += `TOTAL : ${totalFormatted}\n`;
  if (vente.remise && vente.remise > 0) {
    totalsSection += `Remise : ${remiseFormatted}\n`;
  }
  totalsSection += `Montant payé : ${payeFormatted}\n`;

  if (vente.reste_a_payer && vente.reste_a_payer > 0) {
    totalsSection += `Reste dû (Crédit) : ${resteFormatted}\n`;
  } else if (vente.montant_paye > vente.total) {
    totalsSection += `Monnaie rendue : ${formatCfa(vente.montant_paye - vente.total)}\n`;
  }

  let footerSection = `━━━━━━━━━━━━━━━━━━━━━\n`;
  if (settings?.slogan) {
    footerSection += `${settings.slogan}\n`;
  }
  if (settings?.telephone) {
    footerSection += `Contact : ${settings.telephone}\n`;
  }
  if (settings?.receipt_template_id) footerSection += `\nVotre facture PDF suit ce message.\n`;
  footerSection += `Merci pour votre fidélité et à très bientôt chez ${storeName} !`;

  return (
    `REÇU D'ACHAT - ${storeName.toUpperCase()}\n` +
    `Date : ${dateStr}\n` +
    `Réf : #${ref}\n\n` +
    `${greetingFor(vente.date)} ${clientNameDisplay}, toute notre équipe vous remercie chaleureusement pour votre achat et votre confiance !\n\n` +
    `Détails des articles\n\n` +
    `${formattedProducts}\n\n` +
    `${totalsSection}` +
    `${footerSection}`
  );
}

/**
 * Génère la facture A4 PDF ET ouvre WhatsApp avec le message
 */
export function openWhatsAppReceipt(params: WhatsAppReceiptParams): boolean {
  const phone = cleanPhoneNumber(params.clientTelephone || '');
  if (!phone) return false;

  // 1. Ouvre WhatsApp EN PREMIER, de façon synchrone — un modèle HTML se génère de façon
  //    asynchrone (rendu dans un iframe, voir receiptTemplateEngine.ts) ; si on l'attendait
  //    avant window.open, l'appel ne serait plus directement dans la pile du clic utilisateur
  //    et la plupart des navigateurs bloqueraient la popup comme non sollicitée.
  const text = generateWhatsAppReceiptText(params);
  const encodedText = encodeURIComponent(text);
  window.open(`https://wa.me/${phone}?text=${encodedText}`, '_blank');

  // 2. Génère et télécharge la facture A4 en PDF en arrière-plan, à partir du modèle choisi par
  //    la boutique. Sans modèle configuré, il n'y a plus de design de repli : le PDF est
  //    simplement absent, et le message WhatsApp (déjà ouvert ci-dessus) part quand même — c'est
  //    l'essentiel du geste. L'erreur reste en console, sans popup, pour ne pas interrompre un
  //    envoi qui a par ailleurs réussi.
  if (params.downloadPdf !== false) {
    generateReceiptPdf({
      vente: params.vente,
      lignes: params.lignes,
      clientNom: params.clientNom,
      clientTelephone: params.clientTelephone,
      settings: params.settings,
      autoDownload: true,
    }).catch((e) => console.warn('Erreur lors de la génération du PDF facture A4:', e));
  }

  return true;
}

/** Texte du reçu de règlement pour WhatsApp. */
export function texteRecuReglement({ reglement: r, settings }: RecuReglementParams): string {
  const boutique = settings?.nom_site || 'Notre boutique';
  const retour = r.type === 'remboursement_retour';
  const lignes = [
    `*${retour ? 'Reçu de remboursement' : 'Reçu de règlement'}, ${boutique}*`,
    `${new Date(r.date).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}, réf. ${referenceReglement(r)}`,
    '',
    `Bonjour ${r.client_nom},`,
    retour
      ? `Votre retour d'article a réduit votre dette de *${formatCfa(r.montant)}*.`
      : `Nous avons bien reçu votre versement de *${formatCfa(r.montant)}* (${nomMode(r.mode_paiement).toLowerCase()}).`,
  ];
  if (r.dette_apres != null) lignes.push(r.dette_apres > 0 ? `Reste dû : *${formatCfa(r.dette_apres)}*` : 'Votre compte est soldé.');
  lignes.push('', `Merci pour votre confiance.${settings?.telephone ? ` Contact : ${settings.telephone}` : ''}`);
  return lignes.join('\n');
}

/**
 * Envoie le reçu d'un règlement : partage du téléphone avec le PDF quand il existe, sinon le PDF
 * est téléchargé et la conversation WhatsApp du client s'ouvre.
 */
export async function envoyerRecuReglement(params: RecuReglementParams): Promise<void> {
  const texte = texteRecuReglement(params);
  const doc = await creerRecuReglement(params);
  const fichier = new File([doc.output('blob')], nomFichierReglement(params.reglement), { type: 'application/pdf' });

  if (navigator.canShare?.({ files: [fichier] }) && window.matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ text: texte, files: [fichier] });
      return;
    } catch (err) {
      if ((err as Error).name === 'AbortError') return; // partage annulé par l'utilisateur
    }
  }
  doc.save(fichier.name);
  const numero = cleanPhoneNumber(params.clientTelephone || '');
  window.open(`https://wa.me/${numero}?text=${encodeURIComponent(texte)}`, '_blank', 'noopener');
}
