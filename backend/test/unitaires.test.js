// Tests unitaires : aucune base de données nécessaire.  npm run test:unitaires
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import jwt from "jsonwebtoken";
import { config } from "../src/config.js";
import { memoriser, viderCache } from "../src/lib/cache.js";
import { lireJeton } from "../src/lib/auth.js";
import { distanceKm } from "../src/lib/geo.js";
import { hacher, verifier } from "../src/lib/motDePasse.js";
import { lireNote, lirePagination, lireUrl, refuserOperateurs } from "../src/lib/validation.js";
import { nomPublic } from "../src/services/avisService.js";
import { csv } from "../src/services/dashboardService.js";
import { driver } from "../src/services/graph.js";
import { filtrerEtTrier, lireRecherche } from "../src/services/lieuService.js";
import { delaiAvantEssai, estPanne, fusionner } from "../src/services/outboxWorker.js";
import { classer, POIDS, qualite } from "../src/services/recommandation.js";
import { after } from "node:test";

after(() => driver.close());
const refuse = (action, status = 400) => assert.throws(action, e => e.status === status);

describe("Validation", () => {
  test("Adresses web : http(s) seulement", () => {
    assert.equal(lireUrl("https://exemple.ma/a", "Site"), "https://exemple.ma/a");
    assert.equal(lireUrl("", "Site"), "");
    for (const u of ["javascript:alert(1)", "data:text/html,x", "exemple.ma", "ftp://x.y"]) refuse(() => lireUrl(u, "Site"));
    refuse(() => lireUrl("http://exemple.ma", "Photo", { httpsSeul: true }));
  });
  test("Opérateurs MongoDB refusés à toute profondeur", () => {
    refuserOperateurs({ a: [{ b: 1 }], c: "texte $ne." });
    for (const corps of [{ $ne: 1 }, { a: { $gt: "" } }, [{ "a.b": 1 }], JSON.parse('{"__proto__":{"x":1}}')]) refuse(() => refuserOperateurs(corps));
  });
  test("Notes et pagination bornées", () => {
    for (const n of [0, 6, 2.5, "5", null]) refuse(() => lireNote(n));
    assert.deepEqual(lirePagination({}), { page: 1, limite: 24 });
    for (const q of [{ page: "0" }, { limite: "5000" }, { page: "x" }]) refuse(() => lirePagination(q));
  });
  test("La recherche par distance demande une position", () => {
    refuse(() => lireRecherche({ rayonKm: "5" }));
    refuse(() => lireRecherche({ latitude: "31.6" }));
    refuse(() => lireRecherche({ tri: "secret" }));
    assert.equal(lireRecherche({ latitude: "31.6", longitude: "-8", rayonKm: "5" }).rayonKm, 5);
  });
});

describe("Sécurité", () => {
  test("Mot de passe : sel unique et vérification", async () => {
    const [a, b] = [await hacher("motdepasse"), await hacher("motdepasse")];
    assert.notEqual(a, b);
    assert.ok(await verifier("motdepasse", a));
    assert.ok(!await verifier("autre", a));
    assert.ok(!await verifier("motdepasse", undefined));
  });
  test("JWT : signature, algorithme, émetteur et durée contrôlés", () => {
    const options = { issuer: "tourisme-local", audience: "tourisme-local-web", expiresIn: 60 };
    assert.equal(lireJeton(jwt.sign({ sid: "x" }, config.secret, options)).sid, "x");
    assert.throws(() => lireJeton(jwt.sign({}, "autre-secret", options)));
    assert.throws(() => lireJeton(jwt.sign({}, config.secret, { ...options, issuer: "autre" })));
    assert.throws(() => lireJeton(jwt.sign({}, config.secret, { ...options, expiresIn: -1 })));
    assert.throws(() => lireJeton(jwt.sign({}, "", { ...options, algorithm: "none" })));
    assert.throws(() => lireJeton(jwt.sign({}, config.secret, { ...options, algorithm: "HS512" })));
  });
  test("CSV : les formules de tableur sont neutralisées", () => {
    assert.match(csv([["=1+1", 'a"b']]), /"'=1\+1";"a""b"/);
  });
  test("Le nom de famille n'est pas publié", () => {
    assert.equal(nomPublic("Salma Bennani"), "Salma B.");
    assert.equal(nomPublic("Sara"), "Sara");
  });
});

describe("Synchronisation", () => {
  const op = (_id, typeEntite, entiteId, refs = {}) => ({ _id, typeEntite, entiteId, refs });
  test("Doublons fusionnés à la première position", () => {
    const r = fusionner([op(1, "Lieu", "a"), op(2, "Proximite", "p1", { lieuAId: "a", lieuBId: "b" }), op(3, "Lieu", "a"), op(4, "Proximite", "p2", { lieuAId: "a", lieuBId: "b" }), op(5, "Favori", "a")]);
    assert.deepEqual(r.map(x => x.ids), [[1, 3], [2, 4], [5]]);
  });
  test("Attente croissante et plafonnée", () => {
    assert.deepEqual([1, 2, 3, 20].map(delaiAvantEssai), [2000, 4000, 8000, 300000]);
  });
  test("Une panne n'est pas confondue avec une opération fautive", () => {
    assert.ok(estPanne({ code: "ServiceUnavailable", message: "" }));
    assert.ok(!estPanne({ code: "Neo.ClientError.Statement.SyntaxError", message: "" }));
    assert.ok(!estPanne(new Error("Type d'opération inconnu")));
  });
});

const lieu = (_id, nom, categorieId, ville = "Fès", latitude = 34, longitude = -5) => ({ _id, nom, categorieId, categorie: categorieId, ville, latitude, longitude, description: "" });

describe("Recherche", () => {
  const lieux = [lieu("1", "Musée Dar Batha", "Musées"), lieu("2", "Café du musée", "Cafés", "Fès", 34.5), lieu("3", "Jardin Jnan Sbil", "Nature", "Fès", null)];
  const stats = new Map([["1", { visites: 10, moyenne: 4.5 }], ["2", { visites: 50, moyenne: 3 }]]);
  const noms = criteres => filtrerEtTrier(lieux, stats, { texte: "", tri: "pertinence", ...criteres }).map(l => l._id);
  test("Accents ignorés, début du nom prioritaire", () => assert.deepEqual(noms({ texte: "musee" }), ["1", "2"]));
  test("Note minimale : un lieu sans note est écarté", () => assert.deepEqual(noms({ noteMin: 4 }), ["1"]));
  test("Distance : filtre, tri et lieux sans coordonnées", () => {
    const origine = { latitude: 34, longitude: -5 };
    assert.deepEqual(noms({ origine, rayonKm: 10 }), ["1"]);
    assert.deepEqual(noms({ origine, tri: "distance" }), ["1", "2", "3"]);
  });
  test("Distance Casablanca – Rabat proche de 87 km", () => {
    const d = distanceKm({ latitude: 33.5731, longitude: -7.5898 }, { latitude: 34.0209, longitude: -6.8416 });
    assert.ok(d > 80 && d < 90, String(d));
  });
});

describe("Recommandation hybride", () => {
  const lieux = [lieu("1", "Vu", "A"), lieu("2", "Même goût", "A"), lieu("3", "Communauté", "B"), lieu("4", "Neutre", "C"), lieu("5", "Détesté", "D")];
  const entree = { lieux, stats: new Map(), visites: new Set(["1"]), gouts: new Map([["A", 1], ["D", -1]]), exemples: new Map([["A", "Vu"]]), communaute: new Map([["3", 4]]) };
  const ids = (e, n) => classer({ ...entree, ...e }, n).map(x => x.lieu._id);
  test("Les poids totalisent 1", () => assert.equal(Math.round(Object.values(POIDS).reduce((a, b) => a + b) * 100), 100));
  test("Un lieu visité n'est jamais proposé, un goût négatif passe en dernier", () => assert.deepEqual(ids({}), ["2", "3", "4", "5"]));
  test("Chaque proposition est expliquée", () => {
    const r = classer(entree);
    assert.ok(r.every(x => x.raisons.length));
    assert.match(r[0].raisons[0].texte, /« Vu » vous a plu/);
    assert.match(r[1].raisons[0].texte, /4 visiteurs/);
  });
  test("Sans historique, les préférences décident", () => {
    const r = classer({ lieux, stats: new Map(), visites: new Set(), gouts: new Map(), preferences: { categories: ["C"], villes: [] } }, 1);
    assert.equal(r[0].lieu._id, "4");
    assert.equal(r[0].raisons[0].type, "preferences");
  });
  test("Diversité : une catégorie ne remplit pas toute la liste", () => {
    const memes = Array.from({ length: 6 }, (_, i) => lieu(`a${i}`, `A${i}`, "A"));
    const r = classer({ lieux: [...memes, lieu("b", "B", "B")], stats: new Map(), visites: new Set(), gouts: new Map([["A", 1], ["B", 0.8]]) }, 3);
    assert.ok(r.some(x => x.lieu._id === "b"));
  });
  test("Une seule très bonne note ne vaut pas cent bonnes notes", () => {
    assert.ok(qualite({ visites: 1, moyenne: 5 }) < qualite({ visites: 100, moyenne: 4.3 }));
  });
});

test("Cache : un seul calcul pour des demandes simultanées, une erreur n'est pas gardée", async () => {
  viderCache();
  let n = 0;
  const calcul = async () => ++n;
  await Promise.all([memoriser("k", 1000, calcul), memoriser("k", 1000, calcul)]);
  assert.equal(n, 1);
  await assert.rejects(memoriser("e", 1000, async () => { throw new Error("x"); }));
  assert.equal(await memoriser("e", 1000, async () => 7), 7);
});
