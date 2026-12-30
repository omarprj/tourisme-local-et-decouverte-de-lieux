import { useState } from "react";
import { Source, useDonnees, Vide } from "./ui.jsx";

const L = 190, H = 34, PAS = 52;
const X = { visiteur: 10, visite: 260, categorie: 560, suggestion: 850 };
const court = texte => texte.length > 24 ? `${texte.slice(0, 23)}…` : texte;

function Noeud({ type, y, texte, etat, ...actions }) {
  return <g className={`${type} ${etat}`} {...actions}><rect x={X[type]} y={y} width={L} height={H} rx="8" /><text x={X[type] + L / 2} y={y + 22} textAnchor="middle">{court(texte)}</text><title>{texte}</title></g>;
}

const courbe = (x1, y1, x2, y2) => `M${x1} ${y1} C${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2} ${y2}`;

// Dessin en colonnes du voisinage Neo4j d'un visiteur.
export default function Graphe({ visiteurId, nom, ouvrirLieu }) {
  const [survol, setSurvol] = useState(null);
  const [donnees] = useDonnees(`/dashboard/graphe/${visiteurId}`);
  const graphe = donnees?.[0];
  if (!graphe?.neo4jDisponible) return null;
  const { visites, suggestions, proximites } = graphe;
  if (!visites.length) return <div className="graphe panneau"><Vide>{nom} n'a pas encore de visite : le graphe est vide.</Vide></div>;
  const categories = [...new Map(visites.map(v => [v.categorieId, v.categorie])).entries()];
  const hauteur = 40 + PAS * Math.max(visites.length, categories.length, suggestions.length);
  const placer = liste => liste.map((x, i) => [x, 30 + i * PAS + (hauteur - 40 - liste.length * PAS) / 2]);
  const yVisite = new Map(placer(visites).map(([v, y]) => [v.id, y]));
  const ySuggestion = new Map(placer(suggestions).map(([s, y]) => [s.id, y]));
  const yCategorie = new Map(placer(categories).map(([[id], y]) => [id, y]));
  const yVisiteur = hauteur / 2 - H / 2;
  const milieu = y => y + H / 2;
  const appreciees = new Set(visites.filter(v => v.note >= 4).map(v => v.categorieId));
  const point = id => yVisite.has(id) ? { x: X.visite, y: milieu(yVisite.get(id)) } : { x: X.suggestion, y: milieu(ySuggestion.get(id)) };

  // Au survol, seuls le nœud visé, sa catégorie et les nœuds reliés restent nets.
  const categorieDe = new Map([...visites, ...suggestions].map(x => [x.id, x.categorieId]));
  const vise = survol && (categorieDe.get(survol) ?? survol);
  const pale = categorieId => vise && categorieId !== vise ? " pale" : "";
  const noeud = id => ({ etat: pale(categorieDe.get(id) ?? id), onMouseEnter: () => setSurvol(id), onMouseLeave: () => setSurvol(null) });
  return <div className="graphe panneau">
    <h2>Le graphe de {nom} <Source base="Neo4j" /></h2><p className="aide">Survolez un nœud pour suivre sa piste, cliquez sur un lieu pour l’ouvrir.</p>
    <div className="defilement"><svg viewBox={`0 0 1100 ${hauteur}`} role="img" aria-label={`Graphe des visites et suggestions de ${nom}`}>
      {[["visite", "LIEUX VISITÉS (8 derniers)"], ["categorie", "CATÉGORIES"], ["suggestion", "À DÉCOUVRIR"]].map(([cle, titre]) => <text key={cle} className="titre" x={X[cle] + L / 2} y="14" textAnchor="middle">{titre}</text>)}
      {visites.map(v => <g key={v.id} className={pale(v.categorieId)}>
        <path className={v.note >= 4 ? "lien apprecie" : "lien"} d={courbe(X.visiteur + L, milieu(yVisiteur), X.visite, milieu(yVisite.get(v.id)))} />
        <path className="lien" d={courbe(X.visite + L, milieu(yVisite.get(v.id)), X.categorie, milieu(yCategorie.get(v.categorieId)))} />
      </g>)}
      {suggestions.map(s => yCategorie.has(s.categorieId) && <path key={s.id} className={(appreciees.has(s.categorieId) ? "lien apprecie" : "lien") + pale(s.categorieId)} d={courbe(X.categorie + L, milieu(yCategorie.get(s.categorieId)), X.suggestion, milieu(ySuggestion.get(s.id)))} />)}
      {proximites.map(({ de, vers }) => {
        const a = point(de), b = point(vers);
        const d = a.x === b.x
          ? `M${a.x + L} ${a.y} C${a.x + L + 45} ${a.y}, ${b.x + L + 45} ${b.y}, ${b.x + L} ${b.y}`
          : courbe(a.x < b.x ? a.x + L : a.x, a.y, a.x < b.x ? b.x : b.x + L, b.y);
        return <path key={`${de}-${vers}`} className={`lien proche${vise ? " pale" : ""}`} d={d} />;
      })}
      <Noeud type="visiteur" y={yVisiteur} texte={nom} etat="" />
      {visites.map(v => <text key={v.id} className={`note-lien${pale(v.categorieId)}`} x={X.visite - 12} y={milieu(yVisite.get(v.id)) - 4} textAnchor="end">{v.note}&nbsp;★</text>)}
      {visites.map(v => <Noeud key={v.id} type="visite" y={yVisite.get(v.id)} texte={v.nom} {...noeud(v.id)} onClick={() => ouvrirLieu?.(v.id)} />)}
      {categories.map(([id, libelle]) => <Noeud key={id} type="categorie" y={yCategorie.get(id)} texte={libelle} {...noeud(id)} />)}
      {suggestions.map(s => <Noeud key={s.id} type="suggestion" y={ySuggestion.get(s.id)} texte={s.nom} {...noeud(s.id)} onClick={() => ouvrirLieu?.(s.id)} />)}
    </svg></div>
    <div className="legende"><span><i />Lieu apprécié (note 4 ou 5) et sa piste</span><span><i className="proche" />Proximité</span></div>
  </div>;
}
