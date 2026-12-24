import puppeteer from 'puppeteer';
import { RECEIPT_FONT_STACK } from './receiptFonts.js';

// Marge basse réservée à la pagination "Page X / Y" imprimée par Chromium (voir footerTemplate).
export const PDF_BOTTOM_MARGIN_MM = 12;

// Hauteur réellement disponible pour le contenu sur une feuille A4 : 297mm moins la marge basse
// ci-dessus, moins 1mm de sécurité contre les arrondis mm -> px de Chromium.
//
// C'est LA valeur qu'un template doit utiliser pour coller son pied de page en bas de page
// (min-height + flex + margin-top:auto). Un template qui écrit `min-height: 297mm` — le réflexe
// naturel — ne peut par construction JAMAIS tenir sur une page, puisque 297mm dépasse déjà la
// zone imprimable : Chromium bascule alors tout le pied de page sur une 2e page vide.
// receiptTemplate.js réécrit donc 297mm vers cette valeur (voir sanitizeTemplateHtml).
export const PDF_CONTENT_HEIGHT_MM = 297 - PDF_BOTTOM_MARGIN_MM - 1;

// Une seule instance Chromium pour tout le process — un launch() par facture coûterait environ
// 1,5s et finirait par saturer la mémoire du VPS. `browserPromise` (pas juste `browser`) évite
// une course : deux requêtes arrivant avant la fin du tout premier launch() partagent la même
// promesse au lieu de déclencher chacune leur propre navigateur.
let browserPromise = null;

function launchBrowser() {
  return puppeteer.launch({
    headless: 'new',
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
}

async function getBrowser() {
  if (!browserPromise) {
    browserPromise = launchBrowser();
    try {
      const browser = await browserPromise;
      // Si Chromium plante (OOM, crash interne...), le prochain appel doit en relancer un neuf
      // plutôt que de rester bloqué à réutiliser une connexion morte indéfiniment.
      browser.on('disconnected', () => {
        browserPromise = null;
      });
    } catch (err) {
      // Le launch() lui-même a échoué (mauvais executablePath, binaire manquant...) — sans ce
      // reset, browserPromise resterait une promesse rejetée pour toujours : toute génération
      // de facture échouerait jusqu'au prochain redémarrage de l'API, même une fois la cause
      // corrigée. On laisse le prochain appel retenter un launch() propre.
      browserPromise = null;
      throw err;
    }
  }
  return browserPromise;
}

// Convertit un document HTML complet (DOCTYPE/head/body) en PDF A4 — texte vectoriel,
// pagination native, polices réellement chargées (document.fonts.ready), pas de setTimeout
// arbitraire. Un onglet (page) par appel, toujours fermé après usage : jamais le navigateur.
//
// Un modèle est du HTML déposé par le propriétaire, rendu ici, à l'intérieur du réseau du
// serveur : il ne doit pouvoir ni exécuter de script, ni appeler une autre adresse (base de
// données, services internes). Seuls passent les contenus embarqués et `imagesAutorisees` (un
// ancien logo hébergé ailleurs).
export async function htmlToPdf(html, imagesAutorisees = []) {
  const autorisees = new Set(imagesAutorisees.filter((u) => URL.canParse(u || '')).map((u) => new URL(u).href));
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on('request', (requete) => {
      const url = requete.url();
      const permise =
        url === 'about:blank' ||
        url.startsWith('data:') ||
        (requete.resourceType() === 'image' && requete.redirectChain().length === 0 && autorisees.has(url));
      (permise ? requete.continue() : requete.abort()).catch(() => {});
    });
    // « load » attend les images. Une image qui ne répond pas ne doit pas empêcher d'imprimer : au
    // bout de 8 secondes, la facture part sans elle.
    await page.setContent(html, { waitUntil: 'load', timeout: 8000 }).catch((err) => {
      if (err.name !== 'TimeoutError') throw err;
      console.warn('Facture rendue sans attendre toutes ses images.');
    });
    await page.evaluateHandle('document.fonts.ready');
    const pdfBytes = await page.pdf({
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      // Le contenu réel de la page ne va jamais dans ces templates — seulement la pagination,
      // dans une marge dédiée en bas de chaque page. Ces en-têtes n'ont pas accès aux polices du
      // document : la pagination retombe sur Liberation Sans, installée dans le conteneur.
      headerTemplate: '<span></span>',
      footerTemplate:
        `<div style="width:100%;font-size:9px;text-align:center;color:#86868b;font-family:${RECEIPT_FONT_STACK};">` +
        'Page <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
      margin: { top: '0mm', right: '0mm', bottom: `${PDF_BOTTOM_MARGIN_MM}mm`, left: '0mm' },
    });
    // page.pdf() renvoie un Uint8Array, pas un vrai Buffer Node — Express (res.send) ne
    // reconnaît QUE Buffer.isBuffer() comme binaire ; un Uint8Array brut tombe dans sa branche
    // "objet" et se retrouve sérialisé en JSON ({"0":37,"1":80,...}) au lieu d'être envoyé tel
    // quel, corrompant le PDF côté client (et le gonflant au passage, un objet JSON étant bien
    // plus verbeux que les octets qu'il décrit). Invisible en local avec fs.writeFileSync, qui
    // accepte un Uint8Array sans broncher — seule la route HTTP réelle est concernée.
    return Buffer.from(pdfBytes);
  } finally {
    await page.close();
  }
}
