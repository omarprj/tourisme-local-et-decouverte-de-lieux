import { readFile } from "node:fs/promises";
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

const CATEGORIES = ["Musées", "Histoire", "Nature", "Panoramas", "Plages", "Gastronomie", "Cafés", "Souks et artisanat", "Hébergement", "Incontournables"];
const PRENOMS = ["Yassine", "Salma", "Mehdi", "Imane", "Omar", "Khadija", "Hamza", "Nadia", "Anas", "Hajar", "Karim", "Zineb", "Reda", "Meryem", "Ayoub", "Houda", "Soufiane", "Asmae", "Bilal", "Ghita", "Ilyas", "Loubna", "Adil", "Samira", "Tarik"];
const NOMS = ["Alaoui", "Bennani", "Tazi", "El Fassi", "Berrada", "Chraibi", "Idrissi", "Lahlou", "Amrani", "Kettani", "Benjelloun", "Sqalli", "Ouazzani", "Mansouri", "Rachidi", "Naciri", "Filali", "Zeroual", "Hakimi", "Saidi"];
// Fréquentation relative de chaque mois : pics au printemps et en été.
const SAISON = [0.55, 0.6, 0.8, 1, 0.95, 0.85, 1.1, 1.2, 0.85, 0.9, 0.65, 0.75];
const PROXIMITES = 253;

function distanceKm(a, b) {
  const rad = degres => degres * Math.PI / 180;
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

// Relie chaque lieu à son plus proche voisin, puis ajoute les paires les plus courtes.
function relierProches(lieux) {
  const paires = [];
  lieux.forEach((a, i) => lieux.forEach((b, j) => {
    if (i < j && a.ville === b.ville) paires.push({ i, j, km: distanceKm(a, b) });
  }));
  paires.sort((x, y) => x.km - y.km || x.i - y.i || x.j - y.j);
  const relies = new Set();
  const premieres = paires.filter(({ i, j }) => {
    const utile = !relies.has(i) || !relies.has(j);
    if (utile) { relies.add(i); relies.add(j); }
    return utile;
  });
  const choisies = new Set(premieres);
  const degre = new Map();
  const compter = ({ i, j }) => [i, j].forEach(x => degre.set(x, (degre.get(x) ?? 0) + 1));
  premieres.forEach(compter);
  for (const paire of paires) {
    if (choisies.size >= PROXIMITES) break;
    if (choisies.has(paire) || degre.get(paire.i) >= 4 || degre.get(paire.j) >= 4) continue;
    choisies.add(paire);
    compter(paire);
  }
  return [...choisies];
}

// Lieux réels (voir src/data/lieux.json) ; visiteurs, visites et notes entièrement simulés.
export async function seedLargeDemo() {
  const hasard = aleatoire(2026);
  const tirerPondere = (liste, poids) => {
    let reste = hasard() * poids.reduce((s, p) => s + p, 0);
    return liste[Math.max(0, poids.findIndex(p => (reste -= p) < 0))];
  };
  const catalogue = JSON.parse(await readFile(new URL("./data/lieux.json", import.meta.url), "utf8"));
  const existantes = new Map((await db.collection("categories").find({ nom: { $in: CATEGORIES } }).toArray()).map(c => [c.nom, c._id]));
  const categories = CATEGORIES.map((nom, i) => ({ _id: existantes.get(nom) ?? identifiant("65c0", i + 1), nom }));
  const idCategorie = new Map(categories.map(c => [c.nom, c._id]));
  const lieux = catalogue.map(({ categorie, attrait, ...lieu }, i) => ({ _id: identifiant("65b0", i + 1), ...lieu, categorieId: idCategorie.get(categorie) }));
  const visiteurs = Array.from({ length: 500 }, (_, i) => {
    const prenom = PRENOMS[i % PRENOMS.length], nom = NOMS[Math.floor(i / PRENOMS.length)];
    return { _id: identifiant("65a0", i + 1), nom: `${prenom} ${nom}`, email: `${prenom}.${nom}@example.com`.toLowerCase().replace(/ /g, "") };
  });
  const indices = catalogue.map((_, i) => i);
  // Chaque visiteur a trois catégories préférées et fréquente 18 lieux : il reste donc des découvertes à proposer.
  const profils = visiteurs.map(() => {
    const gouts = new Set(Array.from({ length: 3 }, () => CATEGORIES[Math.floor(hasard() * CATEGORIES.length)]));
    const poids = catalogue.map(l => l.attrait ** 2 * (gouts.has(l.categorie) ? 4 : 1));
    return { gouts, lieux: Array.from({ length: 18 }, () => tirerPondere(indices, poids)) };
  });
  const ancre = Date.UTC(2026, 11, 28);
  const jours = Array.from({ length: 730 }, (_, i) => new Date(ancre - i * 86400000));
  const cumul = [];
  // Tendance légèrement croissante, saisonnalité et week-ends plus chargés.
  jours.forEach((jour, i) => cumul.push((cumul[i - 1] ?? 0) +
    SAISON[jour.getUTCMonth()] * (1.25 - i / 1460) * ([0, 6].includes(jour.getUTCDay()) ? 1.6 : 1)));
  const visites = Array.from({ length: 20000 }, (_, i) => {
    const v = Math.floor(hasard() * visiteurs.length);
    const l = profils[v].lieux[Math.floor(hasard() * 18)];
    const seuil = hasard() * cumul.at(-1);
    const moyenne = 2.2 + catalogue[l].attrait * 1.3 + (profils[v].gouts.has(catalogue[l].categorie) ? 0.9 : 0);
    return {
      _id: identifiant("65d0", i + 1), visiteurId: visiteurs[v]._id, lieuId: lieux[l]._id,
      date: jours[cumul.findIndex(x => x > seuil)], note: Math.min(5, Math.max(1, Math.round(moyenne + (hasard() + hasard() - 1) * 1.9)))
    };
  });
  const proximites = relierProches(lieux).map(({ i, j }, n) => ({ _id: identifiant("65e0", n + 1), lieuAId: lieux[i]._id, lieuBId: lieux[j]._id }));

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
