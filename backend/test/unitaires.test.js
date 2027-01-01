// Tests unitaires : aucune base de données nécessaire.  npm run test:unitaires
import assert from "node:assert/strict";
import { after, describe, test } from "node:test";
import jwt from "jsonwebtoken";
import { config } from "../src/config.js";
import { memoriser, viderCache } from "../src/lib/cache.js";
import { lireJeton } from "../src/lib/auth.js";
import { hacher, verifier } from "../src/lib/motDePasse.js";
import { lireNote, refuserOperateurs } from "../src/lib/validation.js";
import { lireFiltres } from "../src/services/dashboardService.js";
import { driver } from "../src/services/graph.js";
import { delaiAvantEssai, estPanne, fusionner } from "../src/services/outboxWorker.js";

after(() => driver.close());
const refuse = (action, status = 400) => assert.throws(action, e => e.status === status);

describe("Validation", () => {
  test("Opérateurs MongoDB refusés à toute profondeur", () => {
    refuserOperateurs({ a: [{ b: 1 }], c: "texte $ne." });
    for (const corps of [{ $ne: 1 }, { a: { $gt: "" } }, [{ "a.b": 1 }], JSON.parse('{"__proto__":{"x":1}}')]) refuse(() => refuserOperateurs(corps));
  });
  test("Notes entières de 1 à 5", () => {
    for (const n of [0, 6, 2.5, "5", null]) refuse(() => lireNote(n));
  });
  test("Période du dashboard : dates valides et ordonnées", () => {
    assert.deepEqual(lireFiltres({ debut: "2026-01-01", fin: "2026-01-31" }), { debut: new Date("2026-01-01"), fin: new Date("2026-01-31") });
    refuse(() => lireFiltres({ debut: "2026-02-01", fin: "2026-01-01" }));
    refuse(() => lireFiltres({ debut: "2026-02-30" }));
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
});

describe("Synchronisation", () => {
  const op = (_id, typeEntite, entiteId, refs = {}) => ({ _id, typeEntite, entiteId, refs });
  test("Doublons fusionnés à la première position", () => {
    const r = fusionner([op(1, "Lieu", "a"), op(2, "Proximite", "p1", { lieuAId: "a", lieuBId: "b" }), op(3, "Lieu", "a"), op(4, "Proximite", "p2", { lieuAId: "a", lieuBId: "b" }), op(5, "Categorie", "a")]);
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

test("Cache : un seul calcul pour des demandes simultanées, une erreur n'est pas gardée", async () => {
  viderCache();
  let n = 0;
  const calcul = async () => ++n;
  await Promise.all([memoriser("k", 1000, calcul), memoriser("k", 1000, calcul)]);
  assert.equal(n, 1);
  await assert.rejects(memoriser("e", 1000, async () => { throw new Error("x"); }));
  assert.equal(await memoriser("e", 1000, async () => 7), 7);
});
