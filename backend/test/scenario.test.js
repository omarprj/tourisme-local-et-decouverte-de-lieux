// Tests d'intégration : backend, MongoDB et Neo4j démarrés.  npm test
// API_URL, APP_ADMIN_EMAIL et APP_ADMIN_PASSWORD permettent d'adapter la cible.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

const base = process.env.API_URL ?? `http://localhost:${process.env.PORT ?? 3000}`;
const suffixe = Date.now().toString(36);
const ville = `Testville-${suffixe}`;
let jeton;

async function appel(chemin, { method = "GET", body, attendu, sansJeton = false } = {}) {
  const reponse = await fetch(`${base}/api${chemin}`, {
    method,
    headers: { "Content-Type": "application/json", ...(sansJeton ? {} : { Authorization: `Bearer ${jeton}` }) },
    body: body && JSON.stringify(body)
  });
  const texte = await reponse.text();
  const data = reponse.headers.get("content-type")?.includes("json") ? JSON.parse(texte) : texte;
  if (attendu) assert.equal(reponse.status, attendu, `${method} ${chemin} : ${texte}`);
  else assert.ok(reponse.ok, `${method} ${chemin} : ${reponse.status} ${texte}`);
  return data;
}

async function synchroniser() {
  for (let essai = 0; essai < 120; essai++) {
    if ((await appel("/sync")).enAttente === 0) return;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.fail("La synchronisation Neo4j n'a pas abouti.");
}

const decouvrir = async body => {
  await synchroniser();
  const resultat = await appel("/dashboard/neo4j", { method: "POST", body });
  assert.equal(resultat.neo4jDisponible, true);
  return resultat;
};

const creer = (collection, body) => appel(`/${collection}`, { method: "POST", body, attendu: 201 });
const d = {};

describe("Scénario du cahier des charges", () => {
  before(async () => {
    ({ token: jeton } = await appel("/auth/login", {
      method: "POST", sansJeton: true,
      body: {
        email: process.env.APP_ADMIN_EMAIL ?? "admin@tourisme.local",
        password: process.env.APP_ADMIN_PASSWORD ?? "admin123"
      }
    }));
    d.culture = await creer("categories", { nom: `Culture ${suffixe}` });
    d.nature = await creer("categories", { nom: `Nature ${suffixe}` });
    d.l1 = await creer("lieux", { nom: "L1 Musée", ville, categorieId: d.culture._id });
    d.l2 = await creer("lieux", { nom: "L2 Jardin", ville, categorieId: d.nature._id });
    d.l3 = await creer("lieux", { nom: "L3 Galerie", ville, categorieId: d.culture._id });
    d.sara = await creer("visiteurs", { nom: "Sara test", email: `sara.${suffixe}@example.com` });
    d.amine = await creer("visiteurs", { nom: "Amine test", email: `amine.${suffixe}@example.com` });
    d.p1 = await creer("proximites", { lieuAId: d.l1._id, lieuBId: d.l2._id });
    d.p2 = await creer("proximites", { lieuAId: d.l3._id, lieuBId: d.l2._id });
    for (const lieu of [d.l1, d.l2]) {
      await creer("visites", { visiteurId: d.amine._id, lieuId: lieu._id, date: "2026-01-10", note: 4 });
    }
  });

  after(async () => {
    for (const visiteur of [d.sara, d.amine]) {
      for (const visite of await appel(`/visites?visiteurId=${visiteur._id}`)) {
        await appel(`/visites/${visite._id}`, { method: "DELETE" });
      }
      await appel(`/visiteurs/${visiteur._id}`, { method: "DELETE" });
    }
    for (const lieu of [d.l1, d.l2, d.l3]) await appel(`/lieux/${lieu._id}`, { method: "DELETE" });
    for (const categorie of [d.culture, d.nature]) await appel(`/categories/${categorie._id}`, { method: "DELETE" });
    await synchroniser();
  });

  test("L'API refuse les requêtes sans jeton et les mauvais identifiants", async () => {
    await appel("/visiteurs", { sansJeton: true, attendu: 401 });
    await appel("/auth/login", { method: "POST", body: { email: "x@y.z", password: "faux" }, attendu: 401 });
  });

  test("Après la visite de L1 notée 5 : L3 proposé, L2 à 1 lien, L3 à 2 liens", async () => {
    d.v1 = await creer("visites", { visiteurId: d.sara._id, lieuId: d.l1._id, date: "2026-02-01", note: 5 });
    const r = await decouvrir({ visiteurId: d.sara._id, lieuId: d.l1._id });
    assert.deepEqual(r.suggestions.map(x => x.id), [d.l3._id]);
    assert.deepEqual(r.lieuxProches.map(x => [x.id, x.distance]), [[d.l2._id, 1], [d.l3._id, 2]]);
    assert.deepEqual(r.visiteursCommuns, [], "un seul lieu commun ne suffit pas");
    assert.deepEqual(r.suggestions[0].parceQue, ["L1 Musée"]);
    const graphe = await appel(`/dashboard/graphe/${d.sara._id}`);
    assert.deepEqual(graphe.visites.map(x => x.id), [d.l1._id]);
    assert.deepEqual(graphe.suggestions.map(x => x.id), [d.l3._id]);
  });

  test("Après la visite de L2 : deux lieux communs avec Amine", async () => {
    await creer("visites", { visiteurId: d.sara._id, lieuId: d.l2._id, date: "2026-02-02", note: 4 });
    const r = await decouvrir({ visiteurId: d.sara._id, visiteurA: d.sara._id, visiteurB: d.amine._id });
    assert.equal(r.visiteursCommuns.find(x => x.id === d.amine._id)?.commun, 2);
    assert.deepEqual(r.historiquesCommuns.map(x => x.id).sort(), [d.l1._id, d.l2._id].sort());
  });

  test("Retour à L1 noté 2 : la dernière note compte, L3 n'est plus proposé", async () => {
    d.v2 = await creer("visites", { visiteurId: d.sara._id, lieuId: d.l1._id, date: "2026-03-01", note: 2 });
    let r = await decouvrir({ visiteurId: d.sara._id });
    // L2 (Nature, note 4) reste apprécié mais déjà visité ; aucun autre lieu Nature.
    assert.deepEqual(r.suggestions, []);
    assert.equal(r.visiteursCommuns.find(x => x.id === d.amine._id)?.commun, 2);
    await appel(`/visites/${d.v2._id}`, { method: "DELETE", attendu: 204 });
    r = await decouvrir({ visiteurId: d.sara._id });
    assert.deepEqual(r.suggestions.map(x => x.id), [d.l3._id], "la suppression restaure la note précédente");
  });

  test("Règles métier : dates, notes, références, doublons, suppressions", async () => {
    const visite = { visiteurId: d.sara._id, lieuId: d.l3._id, date: "2026-01-01", note: 3 };
    for (const invalide of [{ note: 6 }, { note: 2.5 }, { date: "2999-01-01" }, { date: "2026-02-30" }]) {
      await appel("/visites", { method: "POST", body: { ...visite, ...invalide }, attendu: 400 });
    }
    await appel("/visites", { method: "POST", body: { ...visite, lieuId: "f".repeat(24) }, attendu: 404 });
    await appel(`/visites/${d.v1._id}`, { method: "PATCH", body: { lieuId: d.l3._id }, attendu: 400 });
    await appel("/proximites", { method: "POST", body: { lieuAId: d.l2._id, lieuBId: d.l1._id }, attendu: 409 });
    await appel("/proximites", { method: "POST", body: { lieuAId: d.l1._id, lieuBId: d.l1._id }, attendu: 400 });
    await appel(`/lieux/${d.l1._id}`, { method: "PATCH", body: { ville: "Ailleurs" }, attendu: 409 });
    await appel(`/lieux/${d.l1._id}`, { method: "DELETE", attendu: 409 });
    await appel(`/visiteurs/${d.sara._id}`, { method: "DELETE", attendu: 409 });
    await appel(`/categories/${d.culture._id}`, { method: "DELETE", attendu: 409 });
    await appel("/categories", { method: "POST", body: { nom: d.culture.nom }, attendu: 409 });
  });

  test("Retrait d'une proximité répercuté dans le graphe", async () => {
    await appel(`/proximites/${d.p1._id}`, { method: "DELETE", attendu: 204 });
    const r = await decouvrir({ lieuId: d.l1._id });
    assert.deepEqual(r.lieuxProches, []);
  });

  test("Statistiques MongoDB : deux visites d'un même lieu sont deux événements", async () => {
    const stats = await appel(`/dashboard?ville=${encodeURIComponent(ville)}&debut=2026-01-01&fin=2026-01-31`);
    assert.deepEqual(stats.visitesParMois, [{ count: 2, mois: "2026-01" }]);
    const l1 = stats.moyennesParLieu.find(x => x.lieuId === d.l1._id);
    assert.equal(l1.count, 2, "la moyenne porte sur toutes les visites, hors période comprise");
    assert.equal(l1.moyenne, 4.5);
    assert.ok(!stats.moyennesParLieu.some(x => x.lieuId === d.l3._id), "pas de moyenne sans visite");
  });

  test("Synthèse du tableau de bord : période comparée à la précédente et répartitions", async () => {
    const s = await appel(`/dashboard/synthese?ville=${encodeURIComponent(ville)}&debut=2026-01-10&fin=2026-01-31`);
    assert.deepEqual(s.actuel, { visites: 2, moyenne: 4, visiteurs: 1, lieux: 2 });
    assert.equal(s.precedent.visites, 0);
    assert.deepEqual(s.parVille, [{ nom: ville, visites: 2, moyenne: 4 }]);
    assert.deepEqual(s.parCategorie.map(c => c.visites), [1, 1]);
    assert.equal(s.parNote.find(n => n.note === 4).visites, 2);
    assert.equal(s.lieuxFrequentes.length, 2);
  });

  test("Fiche d'un lieu et activité des visiteurs", async () => {
    const fiche = await appel(`/lieux/${d.l1._id}/fiche`);
    assert.equal(fiche.visites, 2);
    assert.equal(fiche.moyenne, 4.5);
    assert.deepEqual(fiche.recentes.map(r => r.visiteur), ["Sara test", "Amine test"]);
    await appel(`/lieux/${"f".repeat(24)}/fiche`, { attendu: 404 });
    const sara = (await appel("/visiteurs/activite")).find(a => a._id === d.sara._id);
    assert.equal(sara.visites, 2);
  });

  test("Coordonnées d'un lieu : facultatives, mais toujours par deux et valides", async () => {
    const chemin = `/lieux/${d.l1._id}`;
    for (const body of [{ latitude: 95, longitude: 0 }, { latitude: 31.6 }, { latitude: "abc", longitude: 1 }]) {
      await appel(chemin, { method: "PATCH", body, attendu: 400 });
    }
    const lieu = await appel(chemin, { method: "PATCH", body: { latitude: "31.62586", longitude: "-7.98916" } });
    assert.deepEqual([lieu.latitude, lieu.longitude], [31.62586, -7.98916]);
  });

  test("Supervision : MongoDB et Neo4j concordent, visites réparties par shard", async () => {
    await synchroniser();
    const etat = await appel("/supervision");
    for (const ligne of etat.coherence) assert.equal(ligne.neo4j, ligne.mongodb, ligne.element);
    assert.equal(etat.shards.length, 2);
    assert.ok(etat.shards.every(s => s.membres === 3));
  });

  test("Inscription : compte visiteur, règles de saisie et droits limités", async () => {
    const compte = { nom: "Visiteur test", email: `Visiteur.${suffixe}@example.com`, password: "motdepasse-test" };
    const inscrire = (body, attendu) => appel("/auth/register", { method: "POST", body, attendu, sansJeton: true });
    await inscrire({ ...compte, password: "court" }, 400);
    await inscrire({ ...compte, email: "invalide" }, 400);
    await inscrire({ ...compte, nom: " " }, 400);
    await inscrire({ ...compte, email: process.env.APP_ADMIN_EMAIL ?? "admin@tourisme.local" }, 409);
    const { utilisateur } = await inscrire({ ...compte, role: "admin" }, 201);
    assert.deepEqual([utilisateur.nom, utilisateur.email, utilisateur.role], ["Visiteur test", compte.email.toLowerCase(), "visiteur"]);
    await inscrire(compte, 409);
    await appel("/auth/login", { method: "POST", body: { ...compte, password: "mauvais-mot" }, attendu: 401 });
    const { token } = await appel("/auth/login", { method: "POST", body: compte });
    const jetonAdmin = jeton;
    jeton = token;
    try {
      await appel("/lieux");
      await appel(`/lieux/${d.l3._id}`, { method: "PATCH", body: { description: "Modifié" }, attendu: 403 });
      await appel(`/lieux/${d.l3._id}`, { method: "DELETE", attendu: 403 });
      await appel("/supervision/reconstruire", { method: "POST", attendu: 403 });
    } finally {
      await appel("/auth/compte", { method: "DELETE", attendu: 204 });
      jeton = jetonAdmin;
    }
    await appel("/auth/login", { method: "POST", body: compte, attendu: 401 });
  });

  test("Cinq mots de passe faux bloquent l'adresse e-mail", async () => {
    const body = { email: `intrus.${suffixe}@example.com`, password: "faux" };
    for (let i = 0; i < 5; i++) await appel("/auth/login", { method: "POST", body, attendu: 401 });
    await appel("/auth/login", { method: "POST", body, attendu: 429 });
  });
});
