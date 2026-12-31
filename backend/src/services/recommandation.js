// Recommandation hybride : un score transparent, somme pondérée de signaux du graphe (Neo4j)
// et de données de MongoDB. Aucun apprentissage automatique : les poids sont fixés à la main.
import { db } from "../db.js";
import { distanceKm, situe } from "../lib/geo.js";
import { journal } from "../lib/journal.js";
import { signauxGraphe } from "./graph.js";
import { statistiquesLieux } from "./lieuService.js";

export const POIDS = { categorie: 0.3, communaute: 0.25, proximite: 0.15, qualite: 0.15, preferences: 0.15 };
const RAYON_PROCHE = 5;

// Moyenne ramenée vers 3 quand les visites sont peu nombreuses : un seul 5/5 ne suffit pas.
export const qualite = ({ visites = 0, moyenne = 0 } = {}) => ((moyenne * visites + 3 * 8) / (visites + 8) - 1) / 4;

/**
 * Fonction pure, testée sans base de données.
 * lieux : candidats complets ; gouts : Map categorieId -> goût entre -1 et 1 ;
 * communaute : Map lieuId -> visiteurs similaires ayant aimé ; voisins : Map lieuId -> nom d'un lieu aimé proche.
 */
export function classer({ lieux, stats, visites, gouts, exemples = new Map(), communaute = new Map(), voisins = new Map(), aimes = [], preferences = {}, position = null }, limite = 12) {
  const categoriesVoulues = new Set((preferences.categories ?? []).map(String));
  const villesVoulues = new Set((preferences.villes ?? []).map(v => v.toLowerCase()));
  const maxCommunaute = Math.max(1, ...communaute.values());
  const notes = [];
  for (const lieu of lieux) {
    const id = String(lieu._id), categorieId = String(lieu.categorieId);
    if (visites.has(id)) continue;
    const gout = gouts.get(categorieId) ?? 0;
    const similaires = communaute.get(id) ?? 0;
    const stat = stats.get(id);
    const reperes = position ? [{ ...position, nom: null }] : aimes;
    const proche = situe(lieu)
      ? reperes.filter(situe).map(r => ({ nom: r.nom, km: distanceKm(r, lieu) })).sort((a, b) => a.km - b.km)[0] : null;
    const lie = !position && voisins.has(id);
    const signaux = {
      categorie: gout,
      communaute: Math.log1p(similaires) / Math.log1p(maxCommunaute),
      proximite: lie ? 1 : proche && proche.km <= RAYON_PROCHE ? 1 - proche.km / RAYON_PROCHE : 0,
      qualite: qualite(stat),
      preferences: (categoriesVoulues.has(categorieId) ? 0.6 : 0) + (villesVoulues.has(lieu.ville.toLowerCase()) ? 0.4 : 0)
    };
    const raisons = [];
    if (gout > 0 && exemples.has(categorieId)) raisons.push({ type: "categorie", texte: `Parce que « ${exemples.get(categorieId)} » vous a plu` });
    if (similaires > 0) raisons.push({ type: "communaute", texte: `Aimé par ${similaires} visiteur${similaires > 1 ? "s" : ""} aux goûts proches des vôtres` });
    if (categoriesVoulues.has(categorieId)) raisons.push({ type: "preferences", texte: `${lieu.categorie} fait partie de vos préférences` });
    if (villesVoulues.has(lieu.ville.toLowerCase())) raisons.push({ type: "preferences", texte: `Dans une ville que vous préférez : ${lieu.ville}` });
    if (lie) raisons.push({ type: "proximite", texte: `Tout près de « ${voisins.get(id)} », que vous avez aimé` });
    else if (signaux.proximite > 0) {
      const distance = proche.km < 1 ? `${Math.max(50, Math.round(proche.km * 20) * 50)} m` : `${proche.km.toFixed(1).replace(".", ",")} km`;
      raisons.push({ type: "proximite", texte: proche.nom ? `À ${distance} de « ${proche.nom} », que vous avez aimé` : `À ${distance} de votre position` });
    }
    if (stat?.visites >= 10 && stat.moyenne >= 3.8) raisons.push({ type: "qualite", texte: `Bien noté : ${stat.moyenne.toFixed(1).replace(".", ",")} / 5 sur ${stat.visites} visites` });
    if (!raisons.length) raisons.push({ type: "decouverte", texte: "Pour découvrir autre chose" });
    const score = Object.entries(POIDS).reduce((s, [cle, poids]) => s + poids * signaux[cle], 0);
    notes.push({ lieu, score, raisons, signaux });
  }
  // Diversité : chaque lieu déjà retenu dans une catégorie baisse le score des suivants de la même catégorie.
  const retenus = [], parCategorie = new Map();
  while (retenus.length < limite && notes.length) {
    const ajuste = n => n.score * 0.88 ** (parCategorie.get(String(n.lieu.categorieId)) ?? 0);
    let meilleur = 0;
    notes.forEach((n, i) => {
      const ecart = ajuste(n) - ajuste(notes[meilleur]);
      if (ecart > 1e-9 || (Math.abs(ecart) <= 1e-9 && n.lieu.nom.localeCompare(notes[meilleur].lieu.nom, "fr") < 0)) meilleur = i;
    });
    const [choisi] = notes.splice(meilleur, 1);
    const cle = String(choisi.lieu.categorieId);
    parCategorie.set(cle, (parCategorie.get(cle) ?? 0) + 1);
    retenus.push(choisi);
  }
  return retenus;
}

const arrondir = n => Math.round(n * 100) / 100;

export async function recommander(visiteur, { ville = "", categorieId = null, position = null, limite = 12 } = {}) {
  const filtre = { visiteurId: visiteur._id };
  const [visites, favoris, lieux, categories, stats] = await Promise.all([
    db.collection("visites").find(filtre).sort({ date: -1, _id: -1 }).toArray(),
    db.collection("favoris").find(filtre).toArray(),
    db.collection("lieux").find({}, { projection: { verrou: 0 } }).toArray(),
    db.collection("categories").find({}).toArray(),
    statistiquesLieux()
  ]);
  const nomCategorie = new Map(categories.map(c => [String(c._id), c.nom]));
  const parId = new Map(lieux.map(l => [String(l._id), { ...l, categorie: nomCategorie.get(String(l.categorieId)) }]));
  // La dernière note d'un lieu fait foi ; un favori vaut un lieu apprécié.
  const derniere = new Map();
  for (const v of visites) if (!derniere.has(String(v.lieuId))) derniere.set(String(v.lieuId), v.note);
  const avis = new Map([...favoris.map(f => [String(f.lieuId), 5]), ...derniere]);
  const cumul = new Map(), exemples = new Map(), aimes = [];
  for (const [id, note] of avis) {
    const lieu = parId.get(id);
    if (!lieu) continue;
    const cle = String(lieu.categorieId);
    cumul.set(cle, (cumul.get(cle) ?? 0) + (note - 3) / 2);
    if (note >= 4) {
      aimes.push(lieu);
      if (!exemples.has(cle)) exemples.set(cle, lieu.nom);
    }
  }
  const maximum = Math.max(1, ...[...cumul.values()].map(Math.abs));
  const gouts = new Map([...cumul].map(([cle, total]) => [cle, total / maximum]));

  let graphe = { communaute: new Map(), voisins: new Map() }, neo4jDisponible = true;
  try {
    graphe = await signauxGraphe(String(visiteur._id));
  } catch (erreur) {
    // Sans Neo4j, les recommandations continuent avec les seuls signaux de MongoDB.
    neo4jDisponible = false;
    journal.alerte("Recommandations sans Neo4j.", { erreur });
  }
  const garder = l => (!ville || l.ville.toLowerCase() === ville.toLowerCase()) && (!categorieId || String(l.categorieId) === String(categorieId));
  const recommandations = classer({
    lieux: [...parId.values()].filter(garder), stats, visites: new Set(derniere.keys()), gouts, exemples,
    ...graphe, aimes, preferences: visiteur.preferences, position
  }, limite);
  const idsFavoris = new Set(favoris.map(f => String(f.lieuId)));
  return {
    neo4jDisponible,
    profil: { visites: visites.length, lieuxAimes: aimes.length, favoris: favoris.length, preferences: Boolean(visiteur.preferences?.categories?.length || visiteur.preferences?.villes?.length) },
    poids: POIDS,
    recommandations: recommandations.map(({ lieu, score, raisons, signaux }) => ({
      ...lieu, ...(stats.get(String(lieu._id)) ?? { visites: 0, moyenne: null }), favori: idsFavoris.has(String(lieu._id)),
      score: arrondir(score), raisons, signaux: Object.fromEntries(Object.entries(signaux).map(([k, v]) => [k, arrondir(v)]))
    }))
  };
}
