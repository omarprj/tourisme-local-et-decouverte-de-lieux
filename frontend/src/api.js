// Le jeton d'accès (15 minutes) reste en mémoire : un script injecté ne le trouve dans aucun stockage.
// La session dure grâce à un cookie HttpOnly, que seul le serveur peut lire.
let jeton = null;
let compte = null;

export const session = {
  compte: () => compte,
  ouvrir: ({ token, utilisateur }) => { jeton = token; compte = utilisateur; },
  fermer: () => { jeton = null; compte = null; }
};

// Un seul renouvellement à la fois, partagé par toutes les requêtes en attente.
let enCours = null;
export function renouveler() {
  enCours ??= fetch("/api/auth/renouveler", { method: "POST" })
    .then(async r => { if (r.ok) session.ouvrir(await r.json()); return r.ok; })
    .catch(() => false)
    .finally(() => { enCours = null; });
  return enCours;
}

const envoyer = (url, { method = "GET", body } = {}) => fetch(`/api${url}`, {
  method,
  headers: { ...(body !== undefined && { "Content-Type": "application/json" }), ...(jeton && { Authorization: `Bearer ${jeton}` }) },
  body: body === undefined ? undefined : JSON.stringify(body)
}).catch(() => { throw new Error("Connexion au serveur impossible. Vérifiez votre réseau."); });

async function requete(url, options) {
  let reponse = await envoyer(url, options);
  if (reponse.status === 401 && jeton) {
    if (await renouveler()) reponse = await envoyer(url, options);
    if (reponse.status === 401) {
      session.fermer();
      window.dispatchEvent(new Event("session-expiree"));
    }
  }
  if (!reponse.ok) {
    const data = await reponse.json().catch(() => ({}));
    throw Object.assign(new Error(data.erreur ?? "Le serveur ne répond pas."), { statut: reponse.status });
  }
  return reponse;
}

export async function api(url, options) {
  const reponse = await requete(url, options);
  const texte = await reponse.text();
  return texte ? JSON.parse(texte) : null;
}

export const jourLocal = (date = new Date()) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export const afficherDate = valeur => new Date(valeur).toLocaleDateString("fr-FR", { timeZone: "UTC" });
export const afficherMoment = valeur => valeur ? new Date(valeur).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" }) : "—";
export const afficherNote = n => n == null ? "—" : n.toFixed(1).replace(".", ",");
