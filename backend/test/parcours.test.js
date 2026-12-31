// Parcours complets d'un visiteur et d'un administrateur.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { admin, creerClient, lienRecu, suffixe, synchroniser } from "./outils.js";

const s = suffixe(), ville = `Parcours-${s}`;
const chef = creerClient(), nora = creerClient(), ali = creerClient();
const comptes = { nora: { nom: "Nora Alami", email: `nora.${s}@example.com`, password: "motdepasse-nora" }, ali: { nom: "Ali Tahiri", email: `ali.${s}@example.com`, password: "motdepasse-ali" } };
const d = {};
const creer = (collection, body) => chef.appel(`/${collection}`, { method: "POST", body, attendu: 201 });
const visiter = (client, lieu, note, commentaire) => client.appel("/moi/visites", { method: "POST", body: { lieuId: lieu._id, date: "2026-03-01", note, commentaire }, attendu: 201 });

describe("Parcours visiteur et administrateur", () => {
  before(async () => {
    await chef.connecter(admin);
    d.a = await creer("categories", { nom: `Parc A ${s}` });
    d.b = await creer("categories", { nom: `Parc B ${s}` });
    d.l1 = await creer("lieux", { nom: "Éden test", ville, categorieId: d.a._id, latitude: 31.6, longitude: -8, adresse: "1, rue des Tests", horaires: "Tous les jours, 9 h – 18 h", siteWeb: "https://example.com", photos: [{ url: "https://example.com/a.jpg", auteur: "Auteur", licence: "CC BY 4.0" }] });
    d.l2 = await creer("lieux", { nom: "Oasis test", ville, categorieId: d.a._id, latitude: 31.61, longitude: -8 });
    d.l3 = await creer("lieux", { nom: "Tour test", ville, categorieId: d.b._id, latitude: 32.6, longitude: -8 });
    await nora.inscrire(comptes.nora);
    await ali.inscrire(comptes.ali);
  });
  after(async () => {
    // La suppression d'un compte efface aussi ses visites, avis et favoris : les lieux deviennent supprimables.
    for (const client of [nora, ali]) await client.appel("/auth/compte", { method: "DELETE" }).catch(() => {});
    for (const l of [d.l1, d.l2, d.l3]) await chef.appel(`/lieux/${l._id}`, { method: "DELETE", attendu: 204 });
    for (const c of [d.a, d.b]) await chef.appel(`/categories/${c._id}`, { method: "DELETE", attendu: 204 });
    await synchroniser(chef);
    const etat = await chef.appel("/supervision");
    for (const l of etat.coherence) assert.equal(l.neo4j, l.mongodb, l.element);
  });

  test("Recherche avancée : texte sans accent, distance, note, pagination", async () => {
    const q = p => nora.appel(`/lieux/recherche?${new URLSearchParams({ ville, ...p })}`);
    assert.deepEqual((await q({ recherche: "eden" })).elements.map(l => l._id), [d.l1._id]);
    const proches = await q({ latitude: 31.6, longitude: -8, rayonKm: 5, tri: "distance" });
    assert.deepEqual(proches.elements.map(l => l._id), [d.l1._id, d.l2._id]);
    assert.ok(proches.elements[1].distance > 1 && proches.elements[1].distance < 1.3);
    const p1 = await q({ limite: 2 }), p2 = await q({ limite: 2, page: 2 });
    assert.deepEqual([p1.total, p1.pages, p1.elements.length, p2.elements.length], [3, 2, 2, 1]);
    await nora.appel("/lieux/recherche?rayonKm=5", { attendu: 400 });
  });

  test("Fiche complète d'un lieu", async () => {
    const { lieu } = await nora.appel(`/lieux/${d.l1._id}/fiche`);
    assert.equal(lieu.adresse, "1, rue des Tests");
    assert.equal(lieu.photos[0].licence, "CC BY 4.0");
  });

  test("Favoris : ajout répété sans doublon, relation dans le graphe, retrait", async () => {
    for (let i = 0; i < 2; i++) await nora.appel(`/moi/favoris/${d.l3._id}`, { method: "PUT", attendu: 204 });
    assert.deepEqual((await nora.appel("/moi/favoris")).map(l => l._id), [d.l3._id]);
    await synchroniser(chef);
    const favoris = (await chef.appel("/supervision")).coherence.find(x => x.element === "A_FAVORI");
    assert.equal(favoris.neo4j, favoris.mongodb);
    await nora.appel(`/moi/favoris/${d.l3._id}`, { method: "DELETE", attendu: 204 });
    assert.deepEqual(await nora.appel("/moi/favoris"), []);
    await nora.appel(`/moi/favoris/${"f".repeat(24)}`, { method: "PUT", attendu: 404 });
  });

  test("Avis : visite obligatoire, une seule note, nom abrégé, modération", async () => {
    await nora.appel(`/lieux/${d.l1._id}/avis`, { method: "PUT", body: { commentaire: "Sans visite" }, attendu: 409 });
    await visiter(nora, d.l1, 5, "Très beau <script>alert(1)</script>");
    const [avis] = (await ali.appel(`/lieux/${d.l1._id}/avis`)).elements;
    assert.deepEqual([avis.auteur, avis.note, avis.leMien], ["Nora A.", 5, false]);
    assert.equal(avis.commentaire, "Très beau <script>alert(1)</script>", "texte gardé tel quel : React l'affiche sans l'exécuter");
    await chef.appel(`/avis/${avis.id}`, { method: "PATCH", body: { masque: true }, attendu: 204 });
    assert.equal((await ali.appel(`/lieux/${d.l1._id}/avis`)).total, 0);
    assert.equal((await nora.appel(`/lieux/${d.l1._id}/avis`)).elements[0].masque, true, "son auteur le voit toujours");
    assert.match((await nora.appel("/moi/notifications")).elements[0].texte, /masqué/);
    await chef.appel(`/avis/${avis.id}`, { method: "PATCH", body: { masque: false }, attendu: 204 });
  });

  test("Historique personnel : modifier et supprimer ses visites, pas celles des autres", async () => {
    const h = await nora.appel("/moi/visites");
    assert.deepEqual([h.total, h.lieuxDistincts, h.noteMoyenne, h.elements[0].lieu.nom], [1, 1, 5, "Éden test"]);
    const chemin = `/moi/visites/${h.elements[0]._id}`;
    await ali.appel(chemin, { method: "PATCH", body: { note: 1 }, attendu: 404 });
    await ali.appel(chemin, { method: "DELETE", attendu: 404 });
    await nora.appel(chemin, { method: "PATCH", body: { note: 4 } });
    assert.equal((await nora.appel(`/lieux/${d.l1._id}/fiche`)).moyenne, 4);
  });

  test("Recommandations : lieu visité exclu, même catégorie proposée avec ses raisons", async () => {
    await synchroniser(chef);
    const r = await nora.appel(`/moi/recommandations?ville=${encodeURIComponent(ville)}`);
    assert.equal(r.neo4jDisponible, true);
    assert.deepEqual(r.recommandations.map(x => x._id), [d.l2._id, d.l3._id]);
    assert.ok(r.recommandations[0].raisons.some(x => x.texte.includes("Éden test")));
  });

  test("Préférences : un nouveau visiteur obtient des propositions adaptées", async () => {
    await ali.appel("/moi/preferences", { method: "PUT", body: { categories: [d.b._id], villes: [ville] } });
    assert.deepEqual((await ali.appel("/moi")).preferences.categories, [d.b._id]);
    const r = await ali.appel(`/moi/recommandations?ville=${encodeURIComponent(ville)}`);
    assert.equal(r.recommandations[0]._id, d.l3._id);
    await ali.appel("/moi/preferences", { method: "PUT", body: { categories: ["f".repeat(24)], villes: [] }, attendu: 404 });
  });

  test("Signalement : une fois par lieu, traité par l'administrateur, auteur prévenu", async () => {
    const body = { lieuId: d.l3._id, type: "ferme", message: "Fermé pour travaux" };
    await ali.appel("/signalements", { method: "POST", body, attendu: 201 });
    await ali.appel("/signalements", { method: "POST", body, attendu: 409 });
    await ali.appel("/signalements", { method: "POST", body: { ...body, type: "xxx" }, attendu: 400 });
    const trouve = (await chef.appel("/signalements?statut=nouveau")).elements.find(x => x.lieuId === d.l3._id);
    assert.deepEqual([trouve.lieu, trouve.auteur], ["Tour test", "Ali Tahiri"]);
    await chef.appel(`/signalements/${trouve._id}`, { method: "PATCH", body: { statut: "traite" }, attendu: 204 });
    const n = await ali.appel("/moi/notifications");
    assert.equal(n.nonLues, 1);
    await ali.appel("/moi/notifications/lues", { method: "POST", attendu: 204 });
    assert.equal((await ali.appel("/moi/notifications")).nonLues, 0);
  });

  test("Profil : nom modifié partout, e-mail protégé par le mot de passe", async () => {
    await nora.appel("/moi", { method: "PATCH", body: { nom: "Nora El Alami" } });
    await nora.appel("/moi", { method: "PATCH", body: { email: `n2.${s}@example.com` }, attendu: 403 });
    await nora.appel("/moi", { method: "PATCH", body: { email: comptes.ali.email, password: comptes.nora.password }, attendu: 409 });
    const { visiteurId } = await nora.appel("/moi");
    assert.equal((await chef.appel("/visiteurs")).find(v => v._id === visiteurId).nom, "Nora El Alami");
  });

  test("Vérification de l'e-mail et mot de passe oublié", async t => {
    const jeton = await lienRecu(comptes.ali.email, "verifier");
    if (!jeton) return t.skip("Les e-mails de l'API ne sont pas lisibles depuis les tests (MAIL_DIR).");
    await ali.appel("/auth/verifier-email", { method: "POST", body: { jeton }, attendu: 204 });
    assert.equal((await ali.appel("/moi")).emailVerifie, true);
    await ali.appel("/auth/verifier-email", { method: "POST", body: { jeton }, attendu: 400 });

    const oubli = email => ali.appel("/auth/mot-de-passe-oublie", { method: "POST", body: { email }, attendu: 202 });
    assert.deepEqual(await oubli(comptes.ali.email), await oubli(`inconnu.${s}@example.com`), "même réponse : les comptes ne sont pas révélés");
    const lien = await lienRecu(comptes.ali.email, "reinitialiser");
    await ali.appel("/auth/reinitialiser", { method: "POST", body: { jeton: lien, password: "court" }, attendu: 400 });
    await ali.appel("/auth/reinitialiser", { method: "POST", body: { jeton: lien, password: "nouveau-secret-ali" }, attendu: 204 });
    await ali.appel("/moi", { attendu: 401 });
    await ali.appel("/auth/reinitialiser", { method: "POST", body: { jeton: lien, password: "encore-un-secret" }, attendu: 400 });
    await ali.appel("/auth/login", { method: "POST", body: comptes.ali, attendu: 401 });
    await ali.connecter({ email: comptes.ali.email, password: "nouveau-secret-ali" });
  });

  test("Changer son mot de passe ferme les autres sessions, pas la sienne", async () => {
    const autre = creerClient();
    await autre.connecter(comptes.nora);
    await nora.appel("/moi/mot-de-passe", { method: "PUT", body: { actuel: "faux", nouveau: "nouveau-secret-nora" }, attendu: 403 });
    await nora.appel("/moi/mot-de-passe", { method: "PUT", body: { actuel: comptes.nora.password, nouveau: "nouveau-secret-nora" }, attendu: 204 });
    await nora.appel("/moi");
    await autre.appel("/moi", { attendu: 401 });
  });

  test("Administration des comptes : suspension immédiate, rôle, garde-fous", async () => {
    const { elements: [compte] } = await chef.appel(`/utilisateurs?recherche=${encodeURIComponent(comptes.nora.email)}`);
    assert.equal(compte.motDePasse, undefined);
    await chef.appel(`/utilisateurs/${compte._id}`, { method: "PATCH", body: { actif: false } });
    await nora.appel("/moi", { attendu: 401 });
    await nora.appel("/auth/login", { method: "POST", body: { email: comptes.nora.email, password: "nouveau-secret-nora" }, attendu: 403 });
    await chef.appel(`/utilisateurs/${compte._id}`, { method: "PATCH", body: { actif: true, role: "admin" } });
    await nora.connecter({ email: comptes.nora.email, password: "nouveau-secret-nora" });
    await nora.appel("/utilisateurs");
    await chef.appel(`/utilisateurs/${compte._id}`, { method: "PATCH", body: { role: "visiteur" } });
    await nora.appel("/utilisateurs", { attendu: 401 });
    await nora.connecter({ email: comptes.nora.email, password: "nouveau-secret-nora" });
    const moi = await chef.appel("/moi");
    await chef.appel(`/utilisateurs/${moi.id}`, { method: "DELETE", attendu: 409 });
    await chef.appel(`/visiteurs/${compte.visiteurId}`, { method: "DELETE", attendu: 409 });
  });

  test("Exports : CSV et PDF valides", async () => {
    assert.match(await chef.appel("/dashboard/export-statistiques.csv"), /visites_par_mois/);
    const pdf = await chef.appel(`/dashboard/export-statistiques.pdf?ville=${encodeURIComponent(ville)}`);
    assert.ok(pdf.startsWith("%PDF-") && pdf.trimEnd().endsWith("%%EOF"));
  });
});
