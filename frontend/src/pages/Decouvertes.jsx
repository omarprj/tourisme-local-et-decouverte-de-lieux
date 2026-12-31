import { useEffect, useMemo, useState } from "react";
import { GitCompareArrows, Heart, Route, Users } from "lucide-react";
import { api, estAdmin, session } from "../api.js";
import Carte from "../Carte.jsx";
import { Couverture, PuceCategorie } from "../categories.jsx";
import Graphe from "../Graphe.jsx";
import { Avatar, Chargement, Entete, Source, Vide, useDonnees, useNotifier } from "../ui.jsx";

const ONGLETS = [["pour-toi", "Suggestions", Heart], ["proches", "Lieux proches", Route], ["comparer", "Comparer deux visiteurs", GitCompareArrows]];

function useNeo4j(corps) {
  const notifier = useNotifier();
  const [resultat, setResultat] = useState(null);
  const cle = JSON.stringify(corps);
  useEffect(() => {
    let actif = true;
    setResultat(null);
    if (corps) api("/dashboard/neo4j", { method: "POST", body: corps }).then(r => actif && setResultat(r)).catch(e => notifier(e.message, "erreur"));
    return () => { actif = false; };
  }, [cle]);
  return resultat;
}

const Choix = ({ libelle, valeur, onChange, options, vide = "Choisir…" }) => <label>{libelle}<select value={valeur} onChange={e => onChange(e.target.value)}><option value="">{vide}</option>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>;

const CarteLieu = ({ lieu, onClick, badge, children }) => <button type="button" className="carte-lieu" onClick={onClick}>
  <Couverture categorie={lieu.categorie} photo={lieu.photo}>{badge && <span className="badge">{badge}</span>}</Couverture>
  <span className="carte-corps"><strong>{lieu.nom}</strong><small>{lieu.ville}</small><PuceCategorie nom={lieu.categorie} />{children}</span>
</button>;

function Suggestions({ visiteurs, categories, villes, ouvrirLieu, initial }) {
  const [visiteurId, setVisiteurId] = useState(initial);
  const [ville, setVille] = useState("");
  const [categorieId, setCategorieId] = useState("");
  const [limite, setLimite] = useState(8);
  const r = useNeo4j(visiteurId ? { visiteurId, ville, categorieId } : null);
  const visiteur = visiteurs.find(v => v._id === visiteurId);
  return <>
    <div className="panneau filtres trois">
      {estAdmin() && <Choix libelle="Visiteur" valeur={visiteurId} onChange={v => { setVisiteurId(v); setLimite(8); }} options={visiteurs.map(v => [v._id, v.nom])} />}
      <Choix libelle="Ville" valeur={ville} onChange={setVille} options={villes.map(v => [v, v])} vide="Toutes" />
      <Choix libelle="Catégorie" valeur={categorieId} onChange={setCategorieId} options={categories.map(c => [c._id, c.nom])} vide="Toutes" />
    </div>
    {!visiteurId ? <div className="panneau"><Vide>Choisissez un visiteur pour voir ses suggestions.</Vide></div> : !r ? <Chargement />
      : !r.neo4jDisponible ? <p className="alerte">{r.message}</p> : <>
        <h2 className="titre-section">{r.suggestions.length} lieu{r.suggestions.length > 1 ? "x" : ""} à découvrir pour {visiteur?.nom} <Source base="Neo4j" /></h2>
        {r.suggestions.length ? <div className="grille-lieux">{varier(r.suggestions).slice(0, limite).map(s => <CarteLieu key={s.id} lieu={s} onClick={() => ouvrirLieu(s.id)}><span className="raison">Parce que « {s.parceQue[0]} » a plu{s.lieuxApprecies > 1 && ` (${s.lieuxApprecies} lieux appréciés dans cette catégorie)`}</span></CarteLieu>)}</div>
          : <div className="panneau"><Vide>Aucun lieu nouveau dans les catégories appréciées.</Vide></div>}
        {r.suggestions.length > limite && <p className="centre"><button className="secondaire" onClick={() => setLimite(limite + 12)}>Afficher plus</button></p>}
        <Graphe key={visiteurId} visiteurId={visiteurId} nom={visiteur?.nom} ouvrirLieu={ouvrirLieu} />
        <article className="panneau"><h2><Users size={18} aria-hidden="true" /> Visiteurs aux lieux communs</h2><p className="aide">Au moins deux lieux distincts en commun.</p>
          {r.visiteursCommuns.length ? <div className="communs">{r.visiteursCommuns.slice(0, 12).map((v, i) => <button type="button" key={v.id ?? i} className="ligne" disabled={!v.id} onClick={() => { setVisiteurId(v.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}><Avatar nom={v.nom} /><span><strong>{v.nom}</strong><small>{v.commun} lieux en commun</small></span></button>)}</div> : <Vide>Personne pour le moment.</Vide>}
        </article>
      </>}
  </>;
}

function Proches({ lieux, categories, ouvrirLieu }) {
  const [lieuId, setLieuId] = useState(() => (lieux.find(l => l.nom === "Place Jemaa el-Fna") ?? lieux[0])?._id ?? "");
  const r = useNeo4j(lieuId ? { lieuId } : null);
  const { points, liens, cadrage } = useMemo(() => {
    const complet = (id, etat) => { const l = lieux.find(x => x._id === id); return l && { ...l, categorie: categories.find(c => c._id === l.categorieId)?.nom, etat }; };
    const depart = complet(lieuId, "choisi");
    const proches = (r?.lieuxProches ?? []).map(x => ({ ...complet(x.id), distance: x.distance }));
    const points = [depart, ...proches].filter(l => l?.latitude != null);
    return { points, liens: depart?.latitude != null ? proches.filter(p => p.latitude != null && p.distance === 1).map(p => [depart, p]) : [], cadrage: r && `${lieuId}-${points.length}` };
  }, [r, lieuId, lieux, categories]);
  return <>
    <div className="panneau filtres un"><Choix libelle="Lieu de départ" valeur={lieuId} onChange={setLieuId} options={lieux.map(l => [l._id, `${l.ville} — ${l.nom}`])} /></div>
    {r && !r.neo4jDisponible && <p className="alerte">{r.message}</p>}
    <div className="grille-2-1">
      {points.length > 0 ? <Carte lieux={points} liens={liens} cadrage={cadrage} hauteur={480} onChoisir={l => ouvrirLieu(l._id)} /> : <div className="panneau"><Vide>Ce lieu n’a pas de coordonnées.</Vide></div>}
      <article className="panneau"><h2>À un ou deux liens <Source base="Neo4j" /></h2><p className="aide">Relations PROCHE_DE depuis le lieu de départ.</p>
        {!r ? <Chargement /> : r.lieuxProches?.length ? <ul className="liste defilante">{r.lieuxProches.map(l => <li key={l.id}><button type="button" className="ligne" onClick={() => ouvrirLieu(l.id)}><span><strong>{l.nom}</strong><small>{l.categorie}</small></span><span className="puce">{l.distance} lien{l.distance > 1 ? "s" : ""}</span></button></li>)}</ul> : <Vide>Aucune proximité.</Vide>}
      </article>
    </div>
  </>;
}

function Comparer({ visiteurs, ouvrirLieu }) {
  const [a, setA] = useState(visiteurs[0]?._id ?? "");
  const [b, setB] = useState("");
  const r = useNeo4j(a && b && a !== b ? { visiteurA: a, visiteurB: b } : null);
  const options = visiteurs.map(v => [v._id, v.nom]);
  return <>
    <div className="panneau filtres deux-champs"><Choix libelle="Visiteur A" valeur={a} onChange={setA} options={options} /><Choix libelle="Visiteur B" valeur={b} onChange={setB} options={options} /></div>
    {!a || !b || a === b ? <div className="panneau"><Vide>Choisissez deux visiteurs différents.</Vide></div> : !r ? <Chargement />
      : !r.neo4jDisponible ? <p className="alerte">{r.message}</p> : <>
        <h2 className="titre-section">{r.historiquesCommuns.length} lieu{r.historiquesCommuns.length > 1 ? "x" : ""} en commun <Source base="Neo4j" /></h2>
        {r.historiquesCommuns.length ? <div className="grille-lieux">{r.historiquesCommuns.map(l => <CarteLieu key={l.id} lieu={l} onClick={() => ouvrirLieu(l.id)} />)}</div> : <div className="panneau"><Vide>Leurs historiques n’ont aucun lieu en commun.</Vide></div>}
      </>}
  </>;
}

// Alterne les catégories appréciées pour varier les premières propositions.
function varier(suggestions) {
  const files = [...Map.groupBy(suggestions, s => s.categorieId).values()];
  return Array.from({ length: Math.max(0, ...files.map(f => f.length)) }, (_, i) => files.map(f => f[i]).filter(Boolean)).flat();
}

export default function Decouvertes({ id, ouvrirLieu }) {
  const admin = estAdmin(), compte = session.compte();
  const [donnees] = useDonnees("/lieux", "/categories", ...(admin ? ["/visiteurs", "/visiteurs/activite"] : []));
  const [onglet, setOnglet] = useState("pour-toi");
  if (!donnees) return <Chargement />;
  // Un visiteur ne voit que ses propres découvertes.
  const [lieux, categories, visiteurs = compte.visiteurId ? [{ _id: compte.visiteurId, nom: compte.nom }] : [], activite = []] = donnees;
  const villes = [...new Set(lieux.map(l => l.ville))].sort((a, b) => a.localeCompare(b));
  const actif = activite.reduce((m, x) => !m || x.visites > m.visites ? x : m, null)?._id ?? compte.visiteurId;
  const commun = { visiteurs, lieux, categories, villes, ouvrirLieu };
  return <>
    <Entete titre="Découvertes" texte="Neo4j parcourt les relations entre visiteurs, lieux et catégories pour proposer de nouvelles idées." />
    <div className="onglets" role="tablist">{ONGLETS.filter(([cle]) => admin || cle !== "comparer").map(([cle, libelle, Icone]) => <button key={cle} role="tab" aria-selected={onglet === cle} onClick={() => setOnglet(cle)}><Icone size={16} aria-hidden="true" />{libelle}</button>)}</div>
    {onglet === "pour-toi" && <Suggestions key={id} {...commun} initial={id ?? actif ?? ""} />}
    {onglet === "proches" && <Proches {...commun} />}
    {onglet === "comparer" && <Comparer {...commun} />}
  </>;
}
