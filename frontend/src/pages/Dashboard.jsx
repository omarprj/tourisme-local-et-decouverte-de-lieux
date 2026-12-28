import { useState } from "react";
import { api, jourLocal, telecharger } from "../api.js";
import Graphe from "../Graphe.jsx";
import { Chargement, Entete, Etoiles, Vide, useDonnees, useNotifier } from "../ui.jsx";

function Resultats({ titre, aide, liste, detail, badge }) {
  return <article className="resultat">
    <h3>{titre}</h3><p className="aide">{aide}</p>
    {!liste ? <Vide>Complétez la sélection ci-dessus.</Vide>
      : !liste.length ? <Vide>Aucun résultat ne correspond à la recherche.</Vide>
        : <ul className="liste">{liste.slice(0, 50).map(x => <li key={x.id}><div><strong>{x.nom}</strong><small>{detail(x)}</small></div>{badge && <span className="puce">{badge(x)}</span>}</li>)}</ul>}
  </article>;
}

function Statistiques({ categories, villes }) {
  const notifier = useNotifier();
  const unAn = new Date(); unAn.setFullYear(unAn.getFullYear() - 1);
  const [filtres, setFiltres] = useState({ debut: jourLocal(unAn), fin: jourLocal(), ville: "", categorieId: "" });
  const requete = new URLSearchParams(Object.entries(filtres).filter(([, v]) => v)).toString();
  const [donnees] = useDonnees(`/dashboard?${requete}`);
  const champ = nom => ({ value: filtres[nom], onChange: e => setFiltres({ ...filtres, [nom]: e.target.value }) });
  const exporter = type => telecharger(`/dashboard/export-${type}.csv?${requete}`, `${type}.csv`).catch(e => notifier(e.message, "erreur"));
  if (!donnees) return <Chargement />;
  const [{ visitesParMois, moyennesParLieu, totaux }] = donnees;
  const max = Math.max(1, ...visitesParMois.map(x => x.count));
  return <>
    <div className="chiffres">{[["Visites", totaux.visites], ["Visiteurs", totaux.visiteurs], ["Lieux", totaux.lieux], ["Catégories", totaux.categories]].map(([libelle, valeur]) => <div className="panneau" key={libelle}><small>{libelle}</small><strong>{valeur.toLocaleString("fr-FR")}</strong></div>)}</div>
    <div className="panneau filtres">
      <label>Début<input type="date" {...champ("debut")} /></label>
      <label>Fin<input type="date" {...champ("fin")} /></label>
      <label>Ville<select {...champ("ville")}><option value="">Toutes</option>{villes.map(v => <option key={v}>{v}</option>)}</select></label>
      <label>Catégorie<select {...champ("categorieId")}><option value="">Toutes</option>{categories.map(c => <option key={c._id} value={c._id}>{c.nom}</option>)}</select></label>
      <div className="exports"><button className="secondaire" onClick={() => exporter("visites")}>Visites CSV</button><button className="secondaire" onClick={() => exporter("statistiques")}>Statistiques CSV</button></div>
    </div>
    <div className="deux">
      <article className="panneau"><h2>Visites par mois <span className="source">MongoDB</span></h2><p className="aide">Selon la date effective, sur la période choisie.</p>
        {visitesParMois.length ? <div className="graphique">{visitesParMois.map(x => <div key={x.mois} title={`${x.mois} : ${x.count} visite(s)`}><span>{x.count}</span><i style={{ height: `${Math.max(2, x.count / max * 100)}%` }} /><small>{x.mois.slice(5)}/{x.mois.slice(2, 4)}</small></div>)}</div> : <Vide>Aucune visite dans la période.</Vide>}
      </article>
      <article className="panneau"><h2>Note moyenne par lieu <span className="source">MongoDB</span></h2><p className="aide">Toutes les visites enregistrées, sans filtre de période.</p>
        {moyennesParLieu.length ? <ul className="liste defilante">{moyennesParLieu.map(x => <li key={x.lieuId}><div><strong>{x.nom}</strong><small>{x.ville} · {x.count} visite(s)</small></div><div className="note"><Etoiles note={x.moyenne} /><b>{x.moyenne.toFixed(2)}</b></div></li>)}</ul> : <Vide>Aucune moyenne disponible.</Vide>}
      </article>
    </div>
  </>;
}

function Decouvertes({ visiteurs, lieux, categories, villes }) {
  const notifier = useNotifier();
  const [choix, setChoix] = useState({ visiteurId: "", lieuId: "", ville: "", categorieId: "", visiteurA: "", visiteurB: "" });
  const [resultat, setResultat] = useState(null);
  const champ = (nom, libelle, options, vide = "Choisir…") => <label>{libelle}<select value={choix[nom]} onChange={e => setChoix({ ...choix, [nom]: e.target.value })}><option value="">{vide}</option>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>;
  const personnes = visiteurs.map(v => [v._id, v.nom]);
  async function explorer(event) {
    event.preventDefault();
    const body = { ...choix };
    if (!body.visiteurA || !body.visiteurB) { delete body.visiteurA; delete body.visiteurB; }
    try { setResultat({ ...await api("/dashboard/neo4j", { method: "POST", body }), visiteurId: body.visiteurId, demande: Date.now() }); }
    catch (e) { notifier(e.message, "erreur"); }
  }
  return <section className="panneau">
    <h2>Découvrir des lieux <span className="source neo4j">Neo4j</span></h2>
    <form className="filtres" onSubmit={explorer}>
      {champ("visiteurId", "Visiteur", personnes)}
      {champ("lieuId", "Lieu de départ", lieux.map(l => [l._id, `${l.nom} — ${l.ville}`]))}
      {champ("ville", "Ville (facultative)", villes.map(v => [v, v]), "Toutes")}
      {champ("categorieId", "Catégorie (facultative)", categories.map(c => [c._id, c.nom]), "Toutes")}
      {champ("visiteurA", "Comparer : visiteur A", personnes)}
      {champ("visiteurB", "avec le visiteur B", personnes)}
      <button>Explorer</button>
    </form>
    {resultat && !resultat.neo4jDisponible && <p className="alerte">{resultat.message}</p>}
    {resultat?.neo4jDisponible && resultat.visiteurId && <Graphe key={resultat.demande} visiteurId={resultat.visiteurId} nom={visiteurs.find(v => v._id === resultat.visiteurId)?.nom} />}
    {resultat?.neo4jDisponible && <div className="resultats">
      <Resultats titre="Nouvelles découvertes" aide="Lieux jamais visités, dans les catégories appréciées." liste={resultat.suggestions} detail={x => `${x.categorie} · ${x.ville} — parce que « ${x.parceQue.join(" » et « ")} » a plu`} badge={x => `${x.lieuxApprecies} lieu(x) apprécié(s)`} />
      <Resultats titre="Lieux proches" aide="Un ou deux liens de proximité depuis le lieu de départ." liste={resultat.lieuxProches} detail={x => `${x.categorie} · ${x.ville}${x.dejaVisite ? " · déjà visité" : ""}`} badge={x => `${x.distance} lien(s)`} />
      <Resultats titre="Visiteurs aux lieux communs" aide="Au moins deux lieux distincts en commun." liste={resultat.visiteursCommuns} detail={() => "Historique partagé"} badge={x => `${x.commun} lieux`} />
      <Resultats titre="Comparaison de deux historiques" aide="Lieux présents dans les deux historiques." liste={resultat.historiquesCommuns} detail={x => `${x.categorie} · ${x.ville}`} />
    </div>}
  </section>;
}

export default function Dashboard() {
  const [donnees] = useDonnees("/visiteurs", "/lieux", "/categories");
  if (!donnees) return <Chargement />;
  const [visiteurs, lieux, categories] = donnees;
  const villes = [...new Set(lieux.map(l => l.ville))].sort();
  return <>
    <Entete titre="Tableau de bord" texte="Statistiques calculées par MongoDB, découvertes calculées par Neo4j." />
    <Statistiques categories={categories} villes={villes} />
    <Decouvertes visiteurs={visiteurs} lieux={lieux} categories={categories} villes={villes} />
  </>;
}
