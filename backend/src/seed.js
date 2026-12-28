import { ObjectId } from "mongodb";
import { db } from "./db.js";
import { enfilerToutLeGraphe } from "./services/syncQueue.js";

const identifiant = (prefixe, n) => new ObjectId(`${prefixe}${n.toString(16).padStart(24 - prefixe.length, "0")}`);

// Jeu du scénario du cahier des charges : Sara n'a encore rien visité, Amine a vu L1 et L2.
export async function seedDemo() {
  if (await db.collection("categories").countDocuments()) return false;
  const [culture, nature, gastronomie] = [1, 2, 3].map(n => identifiant("64c0", n));
  const [sara, amine, leila] = [1, 2, 3].map(n => identifiant("64a0", n));
  const [l1, l2, l3, l4] = [1, 2, 3, 4].map(n => identifiant("64b0", n));
  await db.collection("categories").insertMany([
    { _id: culture, nom: "Culture" }, { _id: nature, nom: "Nature" }, { _id: gastronomie, nom: "Gastronomie" }
  ]);
  await db.collection("visiteurs").insertMany([
    { _id: sara, nom: "Sara", email: "sara@example.com" },
    { _id: amine, nom: "Amine", email: "amine@example.com" },
    { _id: leila, nom: "Leila", email: "leila@example.com" }
  ]);
  await db.collection("lieux").insertMany([
    { _id: l1, nom: "Musée des arts (L1)", ville: "Casablanca", categorieId: culture, description: "Collections artistiques locales." },
    { _id: l2, nom: "Jardin botanique (L2)", ville: "Casablanca", categorieId: nature, description: "Promenade et biodiversité." },
    { _id: l3, nom: "Galerie contemporaine (L3)", ville: "Casablanca", categorieId: culture, description: "Expositions temporaires." },
    { _id: l4, nom: "Marché gourmand", ville: "Rabat", categorieId: gastronomie, description: "Saveurs et producteurs locaux." }
  ]);
  await db.collection("proximites").insertMany([{ lieuAId: l1, lieuBId: l2 }, { lieuAId: l2, lieuBId: l3 }]);
  const jour = recul => new Date(Math.floor(Date.now() / 86400000 - recul) * 86400000);
  await db.collection("visites").insertMany([
    { visiteurId: amine, lieuId: l1, date: jour(40), note: 5 },
    { visiteurId: amine, lieuId: l2, date: jour(12), note: 4 },
    { visiteurId: leila, lieuId: l1, date: jour(70), note: 3 }
  ]);
  await enfilerToutLeGraphe();
  return true;
}

// Générateur pseudo-aléatoire à graine fixe : le jeu est identique à chaque exécution.
function aleatoire(graine) {
  return () => {
    graine = (graine + 0x6d2b79f5) | 0;
    let t = Math.imul(graine ^ (graine >>> 15), 1 | graine);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function seedLargeDemo() {
  const hasard = aleatoire(2026);
  const tirer = liste => liste[Math.floor(hasard() * liste.length)];
  const noms = ["Culture", "Nature", "Gastronomie", "Sport", "Plage", "Art", "Histoire", "Famille", "Artisanat", "Bien-être"];
  const villes = ["Casablanca", "Rabat", "Marrakech", "Fès", "Tanger"];
  const types = ["Musée", "Parc", "Table", "Complexe", "Plage", "Atelier", "Palais", "Espace", "Souk", "Hammam"];

  const existantes = new Map((await db.collection("categories").find({ nom: { $in: noms } }).toArray()).map(c => [c.nom, c._id]));
  const categories = noms.map((nom, i) => ({ _id: existantes.get(nom) ?? identifiant("65c0", i + 1), nom }));
  const visiteurs = Array.from({ length: 500 }, (_, i) => ({
    _id: identifiant("65a0", i + 1), nom: `Visiteur ${String(i + 1).padStart(3, "0")}`, email: `visiteur${i + 1}@example.com`
  }));
  const lieux = Array.from({ length: 200 }, (_, i) => {
    const categorie = i % noms.length;
    const ville = villes[Math.floor(i / 40)];
    return {
      _id: identifiant("65b0", i + 1), nom: `${types[categorie]} ${ville} ${String((i % 40) + 1).padStart(2, "0")}`,
      ville, categorieId: categories[categorie]._id, description: "Lieu fictif du jeu synthétique."
    };
  });
  // Chaque visiteur fréquente un sous-ensemble de lieux : il reste donc des découvertes à proposer.
  const habitudes = visiteurs.map(() => Array.from({ length: 18 }, () => tirer(lieux)));
  const ancre = Date.UTC(2026, 11, 14);
  const visites = Array.from({ length: 20000 }, (_, i) => {
    const v = Math.floor(hasard() * visiteurs.length);
    return {
      _id: identifiant("65d0", i + 1), visiteurId: visiteurs[v]._id, lieuId: tirer(habitudes[v])._id,
      date: new Date(ancre - Math.floor(hasard() * 730) * 86400000), note: 1 + Math.floor(hasard() * 5)
    };
  });
  const proximites = [];
  for (let i = 0; i < lieux.length; i++) {
    for (const saut of [1, 5]) {
      if (lieux[i + saut]?.ville === lieux[i].ville && (saut === 1 || i % 3 === 0)) {
        proximites.push({ _id: identifiant("65e0", proximites.length + 1), lieuAId: lieux[i]._id, lieuBId: lieux[i + saut]._id });
      }
    }
  }

  // $setOnInsert : relancer le script ne duplique rien et n'écrase aucune saisie.
  for (const [collection, documents] of Object.entries({ categories, visiteurs, lieux, visites, proximites })) {
    for (let debut = 0; debut < documents.length; debut += 1000) {
      await db.collection(collection).bulkWrite(documents.slice(debut, debut + 1000).map(doc => {
        const { _id, ...reste } = doc;
        const filter = collection === "visites" ? { _id, visiteurId: doc.visiteurId } : { _id };
        const { visiteurId, ...autres } = reste;
        return { updateOne: { filter, update: { $setOnInsert: collection === "visites" ? autres : reste }, upsert: true } };
      }), { ordered: false });
    }
  }
  const operations = await enfilerToutLeGraphe();
  return {
    categories: categories.length, visiteurs: visiteurs.length, lieux: lieux.length,
    visites: visites.length, proximites: proximites.length, operationsGraphe: operations
  };
}
