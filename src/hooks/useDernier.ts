import { useState } from 'react';

/** Dernière valeur non nulle : garde le contenu d'une fenêtre pendant son animation de fermeture. */
export function useDernier<T>(valeur: T | null): T | null {
  const [derniere, setDerniere] = useState(valeur);
  if (valeur !== null && valeur !== derniere) setDerniere(valeur);
  return valeur ?? derniere;
}
