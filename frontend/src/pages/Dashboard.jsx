// Dashboard du cahier des charges : chaque résultat indique la base qui l'a produit.
import { useEffect, useState } from "react";
import { afficherMoment, api, jourLocal } from "../api.js";
import { CourbeMois, Donnees, nomMois } from "../charts.jsx";
import { Chargement, Entete, Source, Tableau, Vide, useDonnees, useNotifier } from "../ui.jsx";

const nombre = n => n.toLocaleString("fr-FR");
const decimal = n => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// État de la file : les résultats Neo4j sont relus dès qu'une synchronisation aboutit.
function useSync() {
  const [sync, setSync] = useState(null);
  useEffect(() => {
    const lire = () => api("/sync").then(setSync).catch(() => {});
    lire();
    const minuterie = setInterval(lire, 4000);
    return () => clearInterval(minuterie);
  }, []);
  return sync;
}

function useNeo4j(corps, version) {
  const notifier = useNotifier();
  const [etat, setEtat] = useState({});
  const cle = JSON.stringify(corps);
  useEffect(() => {
    let actif = true;
    if (corps) api("/dashboard/neo4j", { method: "POST", body: corps })
      .then(resultat => actif && setEtat({ cle, resultat })).catch(e => notifier(e.message, "erreur"));
    return () => { actif = false; };
  }, [cle, version]);
  return etat.cle === cle ? etat.resultat : null;
}

const Choix = ({ libelle, valeur, onChange, options, vide = "Choisir…" }) => <label>{libelle}<select value={valeur} onChange={e => onChange(e.target.value)}><option value="">{vide}</option>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>;

// Attente, panne de Neo4j, liste vide ou résultats.
function Resultats({ r, liste, vide, children }) {
  if (!r) return <Chargement />;
  if (!r.neo4jDisponible) return <p className="alerte">{r.message}</p>;
  return r[liste].length ? children(r[liste]) : <Vide>{vide}</Vide>;
}

function debutParDefaut() {
  const d = new Date();
  return jourLocal(new Date(d.getFullYear(), d.getMonth() - 11, 1));
}

export default function Dashboard() {
  const [periode, setPeriode] = useState({ debut: debutParDefaut(), fin: jourLocal() });
  const [visiteurId, setVisiteurId] = useState("");
  const [ville, setVille] = useState("");
  const [lieuId, setLieuId] = useState("");
  const [visiteurB, setVisiteurB] = useState("");
  const [catalogue] = useDonnees("/lieux", "/visiteurs");
  const [stats] = useDonnees(`/dashboard?debut=${periode.debut}&fin=${periode.fin}`);
  const sync = useSync();
  const version = sync?.derniereReussite;
  const decouvertes = useNeo4j(visiteurId || lieuId ? { visiteurId, ville, lieuId } : null, version);
  const comparaison = useNeo4j(visiteurId && visiteurB && visiteurId !== visiteurB ? { visiteurA: visiteurId, visiteurB } : null, version);
  if (!stats || !catalogue) return <Chargement />;
  const [lieux, visiteurs] = catalogue;
  const [{ visitesParMois, moyennesParLieu }] = stats;
  const moyennes = new Map(moyennesParLieu.map(m => [m.lieuId, m]));
  const villes = [...new Set(lieux.map(l => l.ville))].sort((a, b) => a.localeCompare(b));
  const personnes = visiteurs.map(v => [v._id, v.nom]);
  const date = nom => ({ type: "date", value: periode[nom], onChange: e => e.target.value && setPeriode({ ...periode, [nom]: e.target.value }) });

  return <div className="pile">
    <Entete titre="Dashboard" texte="Statistiques calculées par MongoDB, découvertes parcourues par Neo4j." />
    {sync && <p className={sync.enAttente ? "alerte" : "aide"} role="status">
      {sync.enAttente ? `Suggestions en attente de mise à jour : ${nombre(sync.enAttente)} opération(s) à synchroniser. ` : "Graphe à jour. "}
      Dernière synchronisation réussie : {afficherMoment(sync.derniereReussite)}.</p>}

    <article className="panneau"><h2>Visites par mois <Source base="MongoDB" /></h2>
      <div className="panneau filtres deux-champs"><label>Début<input {...date("debut")} /></label><label>Fin<input {...date("fin")} /></label></div>
      {visitesParMois.length ? <><CourbeMois points={visitesParMois} />
        <Donnees entetes={["Mois", "Visites"]} lignes={visitesParMois.map(m => [nomMois(m.mois), nombre(m.count)])} /></>
        : <Vide>Aucune visite sur cette période.</Vide>}
    </article>

    <h2 className="titre-section">Note moyenne par lieu <Source base="MongoDB" /></h2>
    <p className="aide">Toutes les visites enregistrées. Un lieu sans visite n’a pas de moyenne.</p>
    <Tableau lignes={lieux} vide="Aucun lieu." colonnes={[
      ["Lieu", l => l.nom, l => l.nom],
      ["Ville", l => l.ville, l => l.ville],
      ["Note moyenne", l => moyennes.has(l._id) ? `${decimal(moyennes.get(l._id).moyenne)} / 5` : "—"],
      ["Visites", l => nombre(moyennes.get(l._id)?.count ?? 0)]
    ]} />

    <div className="panneau filtres trois">
      <Choix libelle="Visiteur" valeur={visiteurId} onChange={setVisiteurId} options={personnes} />
      <Choix libelle="Ville des suggestions (facultative)" valeur={ville} onChange={setVille} options={villes.map(v => [v, v])} vide="Toutes" />
      <Choix libelle="Lieu de départ (proximités)" valeur={lieuId} onChange={setLieuId} options={lieux.map(l => [l._id, `${l.ville} — ${l.nom}`])} />
    </div>

    <div className="deux">
      <article className="panneau"><h2>Lieux recommandés <Source base="Neo4j" /></h2>
        <p className="aide">Lieux non visités, dans les catégories des lieux notés 4 ou 5.</p>
        {!visiteurId ? <Vide>Choisissez un visiteur.</Vide> : <Resultats r={decouvertes} liste="suggestions" vide="Aucun lieu à recommander.">
          {liste => <ul className="liste defilante">{liste.map(s => <li key={s.id}><div><strong>{s.nom}</strong><small>{s.categorie} · {s.ville} — parce que « {s.parceQue.join(" » et « ")} » a plu</small></div><span className="puce">{s.lieuxApprecies} apprécié(s)</span></li>)}</ul>}
        </Resultats>}
      </article>
      <article className="panneau"><h2>Lieux proches <Source base="Neo4j" /></h2>
        <p className="aide">À un ou deux liens PROCHE_DE. Un lieu proche n’est pas forcément une suggestion.</p>
        {!lieuId ? <Vide>Choisissez un lieu de départ.</Vide> : <Resultats r={decouvertes} liste="lieuxProches" vide="Aucun lieu proche.">
          {liste => <ul className="liste defilante">{liste.map(l => <li key={l.id}><div><strong>{l.nom}</strong><small>{l.categorie} · {l.ville}{visiteurId && l.dejaVisite ? " · déjà visité" : ""}</small></div><span className="puce">{l.distance} lien{l.distance > 1 ? "s" : ""}</span></li>)}</ul>}
        </Resultats>}
      </article>
    </div>

    <div className="deux">
      <article className="panneau"><h2>Visiteurs aux lieux communs <Source base="Neo4j" /></h2>
        <p className="aide">Au moins deux lieux distincts en commun.</p>
        {!visiteurId ? <Vide>Choisissez un visiteur.</Vide> : <Resultats r={decouvertes} liste="visiteursCommuns" vide="Aucun visiteur avec deux lieux communs.">
          {liste => <ul className="liste defilante">{liste.map(v => <li key={v.id}><div><strong>{v.nom}</strong></div><span className="puce">{v.commun} lieux communs</span></li>)}</ul>}
        </Resultats>}
      </article>
      <article className="panneau"><h2>Comparer deux visiteurs <Source base="Neo4j" /></h2>
        <p className="aide">Le visiteur choisi ci-dessus est comparé à un second.</p>
        <div className="panneau filtres un"><Choix libelle="Second visiteur" valeur={visiteurB} onChange={setVisiteurB} options={personnes.filter(([v]) => v !== visiteurId)} /></div>
        {!visiteurId || !visiteurB || visiteurId === visiteurB ? <Vide>Choisissez deux visiteurs différents.</Vide>
          : <Resultats r={comparaison} liste="historiquesCommuns" vide="Aucun lieu en commun.">
            {liste => <ul className="liste defilante">{liste.map(l => <li key={l.id}><div><strong>{l.nom}</strong><small>{l.categorie} · {l.ville}</small></div></li>)}</ul>}
          </Resultats>}
      </article>
    </div>
  </div>;
}
