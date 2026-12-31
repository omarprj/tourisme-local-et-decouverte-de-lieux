// Recherche avancée du catalogue : texte, ville, catégorie, note, distance, tri et pagination.
import { ObjectId } from "mongodb";
import { db } from "../db.js";
import { HttpError } from "../errors.js";
import { memoriser } from "../lib/cache.js";
import { distanceKm, situe } from "../lib/geo.js";
import { echapperRegex, lireChoix, lireCoordonnee, lireId, lirePagination, lireTexte, paginer } from "../lib/validation.js";

const TRIS = ["pertinence", "note", "popularite", "nom", "distance"];

// Note moyenne et nombre de visites de chaque lieu, tous visiteurs confondus.
export const statistiquesLieux = () => memoriser("lieux:stats", 30e3, async () => new Map(
  (await db.collection("visites").aggregate([
    { $group: { _id: "$lieuId", visites: { $sum: 1 }, moyenne: { $avg: "$note" } } }
  ]).toArray()).map(x => [String(x._id), { visites: x.visites, moyenne: Math.round(x.moyenne * 100) / 100 }])
));

const sansAccent = texte => texte.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function lireNombre(valeur, libelle, min, max) {
  if (valeur === undefined || valeur === "") return null;
  const n = Number(valeur);
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `${libelle} invalide.`);
  return n;
}

export function lireRecherche(query) {
  const latitude = lireCoordonnee(query.latitude, "Latitude", 90);
  const longitude = lireCoordonnee(query.longitude, "Longitude", 180);
  if ((latitude === null) !== (longitude === null)) throw new HttpError(400, "Indiquez la latitude et la longitude.");
  const criteres = {
    texte: lireTexte(query.recherche, "Recherche", { max: 100, facultatif: true }),
    ville: lireTexte(query.ville, "Ville", { max: 60, facultatif: true }),
    categorieId: query.categorieId ? lireId(query.categorieId, "Catégorie") : null,
    noteMin: lireNombre(query.noteMin, "Note minimale", 1, 5),
    rayonKm: lireNombre(query.rayonKm, "Distance", 0.1, 2000),
    origine: latitude === null ? null : { latitude, longitude },
    tri: query.tri ? lireChoix(query.tri, "Tri", TRIS) : "pertinence",
    ...lirePagination(query)
  };
  if ((criteres.rayonKm || criteres.tri === "distance") && !criteres.origine) {
    throw new HttpError(400, "Indiquez une position de départ pour filtrer ou trier par distance.");
  }
  return criteres;
}

export function filtrerEtTrier(lieux, stats, { texte, noteMin, rayonKm, origine, tri }) {
  const mots = sansAccent(texte).split(/\s+/).filter(Boolean);
  const candidats = [];
  for (const lieu of lieux) {
    const nom = sansAccent(lieu.nom);
    const contenu = sansAccent(`${lieu.nom} ${lieu.ville} ${lieu.categorie ?? ""} ${lieu.description ?? ""} ${lieu.adresse ?? ""}`);
    if (!mots.every(m => contenu.includes(m))) continue;
    const { visites = 0, moyenne = null } = stats.get(String(lieu._id)) ?? {};
    if (noteMin && !(moyenne >= noteMin)) continue;
    const distance = origine && situe(lieu) ? Math.round(distanceKm(origine, lieu) * 100) / 100 : null;
    if (rayonKm && (distance === null || distance > rayonKm)) continue;
    // Un mot trouvé dans le nom compte plus que dans la description.
    const pertinence = mots.reduce((s, m) => s + (nom.startsWith(m) ? 3 : nom.includes(m) ? 2 : 0), 0);
    candidats.push({ ...lieu, visites, moyenne, distance, pertinence });
  }
  const alphabet = (a, b) => a.nom.localeCompare(b.nom, "fr");
  const ordre = {
    pertinence: (a, b) => b.pertinence - a.pertinence || b.visites - a.visites,
    note: (a, b) => (b.moyenne ?? 0) - (a.moyenne ?? 0) || b.visites - a.visites,
    popularite: (a, b) => b.visites - a.visites,
    distance: (a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity),
    nom: () => 0
  }[tri];
  return candidats.sort((a, b) => ordre(a, b) || alphabet(a, b)).map(({ pertinence, ...lieu }) => lieu);
}

export async function rechercherLieux(query) {
  const criteres = lireRecherche(query);
  const filtre = {};
  if (criteres.categorieId) filtre.categorieId = criteres.categorieId;
  if (criteres.ville) filtre.ville = { $regex: `^${echapperRegex(criteres.ville)}$`, $options: "i" };
  const [lieux, categories, stats] = await Promise.all([
    db.collection("lieux").find(filtre, { projection: { verrou: 0 } }).toArray(),
    db.collection("categories").find({}, { projection: { nom: 1 } }).toArray(),
    statistiquesLieux()
  ]);
  const noms = new Map(categories.map(c => [String(c._id), c.nom]));
  const resultat = filtrerEtTrier(lieux.map(l => ({ ...l, categorie: noms.get(String(l.categorieId)) })), stats, criteres);
  const debut = (criteres.page - 1) * criteres.limite;
  return paginer(resultat.slice(debut, debut + criteres.limite), resultat.length, criteres);
}

// Lieux complets (catégorie, note) pour une liste d'identifiants, dans le même ordre.
export async function completerLieux(ids) {
  const [lieux, categories, stats] = await Promise.all([
    db.collection("lieux").find({ _id: { $in: ids.map(id => new ObjectId(id)) } }, { projection: { verrou: 0 } }).toArray(),
    db.collection("categories").find({}, { projection: { nom: 1 } }).toArray(),
    statistiquesLieux()
  ]);
  const noms = new Map(categories.map(c => [String(c._id), c.nom]));
  const parId = new Map(lieux.map(l => [String(l._id), { ...l, categorie: noms.get(String(l.categorieId)), ...(stats.get(String(l._id)) ?? { visites: 0, moyenne: null }) }]));
  return ids.map(id => parId.get(String(id))).filter(Boolean);
}
