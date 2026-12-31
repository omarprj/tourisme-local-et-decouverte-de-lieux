// Petit cache mémoire pour les agrégats coûteux. Vidé dès qu'une visite ou un lieu change dans cette instance.
const entrees = new Map();

export async function memoriser(cle, dureeMs, calculer) {
  const connue = entrees.get(cle);
  if (connue && connue.fin > Date.now()) return connue.valeur;
  if (entrees.size > 200) entrees.clear();
  // La promesse elle-même est gardée : dix requêtes simultanées ne déclenchent qu'un calcul.
  const valeur = calculer();
  entrees.set(cle, { valeur, fin: Date.now() + dureeMs });
  valeur.catch(() => entrees.delete(cle));
  return valeur;
}

export const viderCache = () => entrees.clear();
