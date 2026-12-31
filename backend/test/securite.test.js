// Tests de sécurité : chaque attaque doit être refusée par le serveur, sans l'aide de l'interface.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { admin, creerClient, suffixe } from "./outils.js";

const s = suffixe();
const chef = creerClient(), visiteur = creerClient(), anonyme = creerClient();
const compte = { nom: "Zoé Sécurité", email: `zoe.${s}@example.com`, password: "motdepasse-zoe" };
const inconnu = "f".repeat(24);

describe("Sécurité", () => {
  before(async () => { await chef.connecter(admin); await visiteur.inscrire(compte); });
  after(() => visiteur.appel("/auth/compte", { method: "DELETE", attendu: 204 }));

  test("Sans connexion, seules les routes publiques répondent", async () => {
    for (const chemin of ["/lieux", "/lieux/recherche", "/categories", "/visiteurs", "/visites", "/moi", "/moi/favoris", "/utilisateurs", "/avis", "/signalements", "/dashboard", "/supervision", "/sync"]) {
      await anonyme.appel(chemin, { attendu: 401 });
    }
    await anonyme.appel("/health");
    await anonyme.appel("/metrics", { attendu: 404 });
  });

  test("Un visiteur ne peut ni administrer ni lire les données des autres", async () => {
    const interdits = [
      ["GET", "/visiteurs"], ["GET", "/visites"], ["GET", "/utilisateurs"], ["GET", "/avis"], ["GET", "/signalements"], ["GET", "/supervision"],
      ["GET", "/dashboard/export-visites.csv"], ["GET", "/dashboard/export-statistiques.pdf"], ["GET", `/dashboard/graphe/${inconnu}`],
      ["POST", "/lieux"], ["PATCH", `/lieux/${inconnu}`], ["DELETE", `/lieux/${inconnu}`], ["POST", "/categories"], ["DELETE", `/categories/${inconnu}`],
      ["POST", "/proximites"], ["POST", "/visites"], ["POST", "/supervision/reconstruire"], ["POST", "/supervision/relancer"], ["PATCH", `/utilisateurs/${inconnu}`]
    ];
    for (const [method, chemin] of interdits) await visiteur.appel(chemin, { method, body: method === "GET" ? undefined : {}, attendu: 403 });
    for (const cle of ["visiteurId", "visiteurA", "visiteurB"]) await visiteur.appel("/dashboard/neo4j", { method: "POST", body: { [cle]: inconnu }, attendu: 403 });
  });

  test("Le rôle ne se choisit ni à l'inscription ni dans le profil", async () => {
    await visiteur.appel("/moi", { method: "PATCH", body: { nom: compte.nom, role: "admin", actif: true, emailVerifie: true } });
    const moi = await visiteur.appel("/moi");
    assert.deepEqual([moi.role, moi.emailVerifie], ["visiteur", false]);
  });

  test("Injections NoSQL refusées dans le corps et dans l'adresse", async () => {
    await anonyme.appel("/auth/login", { method: "POST", body: { email: { $gt: "" }, password: { $gt: "" } }, attendu: 400 });
    await anonyme.appel("/auth/reinitialiser", { method: "POST", body: { jeton: { $ne: null }, password: "motdepasse-pirate" }, attendu: 400 });
    await visiteur.appel("/moi/visites", { method: "POST", body: { lieuId: { $ne: null }, date: "2026-01-01", note: 5 }, attendu: 400 });
    const total = (await visiteur.appel("/lieux")).length;
    assert.equal((await visiteur.appel("/lieux?ville[$ne]=x")).length, total, "paramètre inconnu, donc ignoré");
    assert.equal((await visiteur.appel(`/lieux?ville=${encodeURIComponent(".*")}`)).length, 0, "expression régulière neutralisée");
  });

  test("Liens dangereux refusés dans une fiche de lieu", async () => {
    const [lieu] = await chef.appel("/lieux");
    for (const body of [{ siteWeb: "javascript:alert(1)" }, { photos: [{ url: "javascript:alert(1)" }] }, { photos: [{ url: "/lieux/../secret.webp" }] }]) {
      await chef.appel(`/lieux/${lieu._id}`, { method: "PATCH", body, attendu: 400 });
    }
  });

  test("Jeton falsifié ou sans signature refusé", async () => {
    const [entete, charge, signature] = visiteur.jeton.split(".");
    const code = x => Buffer.from(JSON.stringify(x)).toString("base64url");
    const donnees = { ...JSON.parse(Buffer.from(charge, "base64url")), role: "admin" };
    for (const jeton of [`${entete}.${code(donnees)}.${signature}`, `${code({ alg: "none", typ: "JWT" })}.${code(donnees)}.`, "x", ""]) {
      await anonyme.appel("/utilisateurs", { entetes: { Authorization: `Bearer ${jeton}` }, attendu: 401 });
    }
  });

  test("Session : cookie protégé, renouvellement, ancien cookie toléré brièvement, déconnexion", async () => {
    const c = creerClient();
    await c.connecter(compte);
    assert.match(c.derniere.headers.getSetCookie()[0], /HttpOnly.*SameSite=Strict/i);
    const ancien = c.cookie, jeton = c.jeton;
    await c.appel("/auth/renouveler", { method: "POST" });
    assert.notEqual(c.cookie, ancien);
    await creerClient().appel("/auth/renouveler", { method: "POST", entetes: { Cookie: ancien } });
    await c.appel("/auth/deconnexion", { method: "POST", attendu: 204 });
    c.jeton = jeton;
    await c.appel("/moi", { attendu: 401 });
    await creerClient().appel("/auth/renouveler", { method: "POST", entetes: { Cookie: ancien }, attendu: 401 });
  });

  test("CSRF : une écriture venue d'un autre site est refusée", async () => {
    await visiteur.appel("/auth/renouveler", { method: "POST", entetes: { Origin: "https://site-pirate.example" }, attendu: 403 });
    await visiteur.appel("/lieux", { entetes: { Origin: "https://site-pirate.example" } });
    assert.equal(visiteur.derniere.headers.get("access-control-allow-origin"), null);
  });

  test("En-têtes de protection présents, technologie masquée", async () => {
    await visiteur.appel("/health");
    const h = visiteur.derniere.headers;
    assert.equal(h.get("x-content-type-options"), "nosniff");
    assert.match(h.get("content-security-policy"), /default-src 'none'/);
    assert.equal(h.get("x-powered-by"), null);
  });

  test("Corps invalide, trop gros ou adresse mal encodée : erreur claire, sans détail interne", async () => {
    await visiteur.appel("/moi", { method: "PATCH", brut: "{", attendu: 400 });
    await visiteur.appel("/moi", { method: "PATCH", body: { nom: "x".repeat(200000) }, attendu: 413 });
    await visiteur.appel("/lieux/%E0%A4%A/fiche", { attendu: 400 });
    const r = await visiteur.appel("/lieux/abc/fiche", { attendu: 400 });
    assert.deepEqual(Object.keys(r), ["erreur"]);
  });
});
