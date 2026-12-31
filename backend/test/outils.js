// Outils partagés par les tests d'intégration. L'API, MongoDB et Neo4j doivent être démarrés.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

export const base = process.env.API_URL ?? `http://localhost:${process.env.PORT ?? 3000}`;
export const admin = { email: process.env.APP_ADMIN_EMAIL ?? "admin@tourisme.local", password: process.env.APP_ADMIN_PASSWORD ?? "admin123" };
export const suffixe = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

// Client HTTP avec son propre jeton et ses propres cookies.
export function creerClient() {
  const client = { jeton: null, cookie: "" };
  client.appel = async (chemin, { method = "GET", body, attendu, entetes = {}, brut } = {}) => {
    const reponse = await fetch(`${base}/api${chemin}`, {
      method,
      headers: { "Content-Type": "application/json", ...(client.jeton && { Authorization: `Bearer ${client.jeton}` }), ...(client.cookie && { Cookie: client.cookie }), ...entetes },
      body: brut ?? (body === undefined ? undefined : JSON.stringify(body))
    });
    client.derniere = reponse;
    const cookie = reponse.headers.getSetCookie().find(c => c.startsWith("tourisme_session="));
    if (cookie) client.cookie = cookie.split(";")[0];
    const texte = await reponse.text();
    if (attendu) assert.equal(reponse.status, attendu, `${method} ${chemin} : ${texte.slice(0, 300)}`);
    else assert.ok(reponse.ok, `${method} ${chemin} : ${reponse.status} ${texte.slice(0, 300)}`);
    return reponse.headers.get("content-type")?.includes("json") ? JSON.parse(texte) : texte;
  };
  client.connecter = async identifiants => {
    const session = await client.appel("/auth/login", { method: "POST", body: identifiants });
    client.jeton = session.token;
    return session;
  };
  client.inscrire = async compte => {
    const session = await client.appel("/auth/register", { method: "POST", body: compte, attendu: 201 });
    client.jeton = session.token;
    return session;
  };
  return client;
}

export async function synchroniser(client) {
  for (let essai = 0; essai < 120; essai++) {
    if ((await client.appel("/sync")).enAttente === 0) return;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.fail("La synchronisation Neo4j n'a pas abouti.");
}

// Lien reçu par e-mail, lu dans MAIL_DIR (mode sans SMTP). null si le dossier n'est pas accessible aux tests.
export async function lienRecu(email, page) {
  const dossier = process.env.MAIL_DIR ?? "courriers";
  for (let essai = 0; essai < 20; essai++) {
    const fichiers = (await readdir(dossier).catch(() => [])).filter(f => f.includes(email)).sort().reverse();
    for (const fichier of fichiers) {
      const trouve = (await readFile(path.join(dossier, fichier), "utf8")).match(new RegExp(`#${page}/([\\w-]+)`));
      if (trouve) return trouve[1];
    }
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  return null;
}
