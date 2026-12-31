// Journal structuré : une ligne JSON par événement, lisible par `docker logs` ou un collecteur.
// Les mots de passe, jetons et e-mails n'y sont jamais écrits.
const NIVEAUX = { debug: 10, info: 20, alerte: 30, erreur: 40 };
const seuil = NIVEAUX[process.env.LOG_LEVEL] ?? NIVEAUX.info;

function ecrire(niveau, message, details = {}) {
  if (NIVEAUX[niveau] < seuil) return;
  const { erreur, ...reste } = details;
  const ligne = { date: new Date().toISOString(), niveau, message, ...reste };
  if (erreur) Object.assign(ligne, { erreur: erreur.message, ...(niveau === "erreur" && { pile: erreur.stack }) });
  (NIVEAUX[niveau] >= NIVEAUX.alerte ? process.stderr : process.stdout).write(`${JSON.stringify(ligne)}\n`);
}

export const journal = {
  debug: (message, details) => ecrire("debug", message, details),
  info: (message, details) => ecrire("info", message, details),
  alerte: (message, details) => ecrire("alerte", message, details),
  erreur: (message, details) => ecrire("erreur", message, details)
};
