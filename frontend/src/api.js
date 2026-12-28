const CLE = "tourisme-jeton";

export const jeton = {
  lire: () => sessionStorage.getItem(CLE),
  ecrire: valeur => sessionStorage.setItem(CLE, valeur),
  effacer: () => sessionStorage.removeItem(CLE)
};

async function requete(url, { method = "GET", body } = {}) {
  const reponse = await fetch(`/api${url}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(jeton.lire() ? { Authorization: `Bearer ${jeton.lire()}` } : {})
    },
    body: body && JSON.stringify(body)
  });
  if (reponse.status === 401 && url !== "/auth/login") {
    jeton.effacer();
    window.dispatchEvent(new Event("session-expiree"));
  }
  if (!reponse.ok) {
    const data = await reponse.json().catch(() => ({}));
    throw new Error(data.erreur ?? "Le serveur ne répond pas.");
  }
  return reponse;
}

export async function api(url, options) {
  const reponse = await requete(url, options);
  return reponse.status === 204 ? null : reponse.json();
}

export async function telecharger(url, nom) {
  const blob = await (await requete(url)).blob();
  const lien = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: nom });
  lien.click();
  URL.revokeObjectURL(lien.href);
}

export const jourLocal = (date = new Date()) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export const afficherDate = valeur => new Date(valeur).toLocaleDateString("fr-FR", { timeZone: "UTC" });
