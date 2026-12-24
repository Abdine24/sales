// Bouton « retour » du téléphone. Une fois installée, l'application n'a ni barre d'adresse ni
// flèche de navigateur : ce bouton (ou le geste équivalent) doit fermer la fenêtre ouverte, puis
// revenir à la page précédente, au lieu de quitter l'application en pleine vente.
//
// Chaque fenêtre ouverte et chaque changement de page ajoute une entrée à l'historique du
// navigateur ; `popstate` ferme la fenêtre du dessus, ou change de page s'il n'y en a pas.
interface Fenetre {
  fermer: () => void;
}

const fenetres: Fenetre[] = [];
let retoursIgnores = 0;
let surPage: ((page: string | null) => void) | null = null;

const pageCourante = (): string | null => window.history.state?.page ?? null;

window.addEventListener('popstate', () => {
  if (retoursIgnores > 0) {
    retoursIgnores -= 1;
    return;
  }
  const fenetre = fenetres.pop();
  if (fenetre) fenetre.fermer();
  else surPage?.(pageCourante());
});

/** À l'ouverture d'une fenêtre. Renvoie la fonction à appeler quand elle se ferme. */
export function ouvrirFenetre(fermer: () => void): () => void {
  const fenetre: Fenetre = { fermer };
  fenetres.push(fenetre);
  window.history.pushState({ page: pageCourante() }, '');
  return () => {
    const index = fenetres.indexOf(fenetre);
    if (index === -1) return; // déjà fermée par le bouton retour
    fenetres.splice(index, 1);
    retoursIgnores += 1;
    window.history.back();
  };
}

export const pageInitiale = pageCourante;

export function allerPage(page: string, remplacer = false) {
  if (page === pageCourante()) return;
  if (remplacer) window.history.replaceState({ page }, '');
  else window.history.pushState({ page }, '');
}

export function ecouterPage(callback: (page: string | null) => void): () => void {
  surPage = callback;
  return () => {
    if (surPage === callback) surPage = null;
  };
}
