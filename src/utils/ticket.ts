/**
 * Imprime le ticket de caisse affiché par ReceiptPrint. La page est annoncée à l'imprimante à la
 * taille exacte du ticket (rouleau de 80 mm, longueur mesurée) : sans cela, le navigateur prépare
 * une feuille A4 et réduit le ticket pour la faire tenir sur le rouleau.
 */
export function imprimerTicket(): void {
  const ticket = document.querySelector<HTMLElement>('.print-receipt');
  if (!ticket) return;
  ticket.classList.add('mesure');
  const longueur = Math.ceil((ticket.getBoundingClientRect().height * 25.4) / 96);
  ticket.classList.remove('mesure');

  const style = document.createElement('style');
  // Marges de 4 mm en haut et en bas, 2 mm de réserve. Jamais plus court que large : le
  // navigateur imprimerait en paysage.
  style.textContent = `@page { size: 80mm ${Math.max(longueur + 10, 81)}mm; margin: 4mm; }`;
  document.head.appendChild(style);
  window.addEventListener('afterprint', () => style.remove(), { once: true });
  window.print();
}
