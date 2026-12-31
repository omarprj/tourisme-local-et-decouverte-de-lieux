import { useEffect, useState } from "react";
import { CircleCheck, Gauge, HardDrive, RefreshCw, RotateCcw, Server, Settings2, TriangleAlert, Waypoints } from "lucide-react";
import { afficherMoment, api, estAdmin } from "../api.js";
import { Chargement, Entete, Modal, Source, useNotifier } from "../ui.jsx";

const nombre = n => n.toLocaleString("fr-FR");

export default function Supervision() {
  const notifier = useNotifier();
  const [etat, setEtat] = useState(null);
  const [mesures, setMesures] = useState(null);
  const [confirmation, setConfirmation] = useState(false);
  const lire = () => api("/supervision").then(setEtat).catch(e => notifier(e.message, "erreur"));
  useEffect(() => {
    lire();
    const minuterie = setInterval(() => document.hidden || lire(), 5000);
    return () => clearInterval(minuterie);
  }, []);
  const lancer = action => action().catch(e => notifier(e.message, "erreur"));
  const reconstruire = () => lancer(async () => {
    setConfirmation(false);
    const { operations } = await api("/supervision/reconstruire", { method: "POST" });
    notifier(`${nombre(operations)} opérations mises en file.`);
    await lire();
  });
  const relancer = () => lancer(async () => {
    notifier(`${nombre((await api("/supervision/relancer", { method: "POST" })).relancees)} opération(s) relancée(s).`);
    await lire();
  });
  const mesurer = () => lancer(async () => setMesures(await api("/supervision/index")));
  if (!etat) return <Chargement />;
  const total = etat.shards.reduce((s, x) => s + x.visites, 0) || 1;
  const coherent = etat.coherence.every(l => l.mongodb === l.neo4j);

  return <>
    <Entete titre="Supervision" texte="Cluster MongoDB, graphe Neo4j et synchronisation entre les deux.">{estAdmin() && <button onClick={() => setConfirmation(true)} disabled={etat.sync.enAttente > 0 || !etat.neo4jDisponible}><RefreshCw size={16} aria-hidden="true" />Reconstruire le graphe</button>}</Entete>
    <div className="pile">
      {!etat.neo4jDisponible && <p className="alerte">Neo4j est indisponible. La gestion continue dans MongoDB ; les opérations seront reprises automatiquement.</p>}
      <article className="panneau"><h2>Architecture de la plateforme</h2><p className="aide">Chaque écriture va dans MongoDB, puis une file la recopie dans Neo4j.</p>
        <div className="architecture">
          <div className="bloc"><Server size={20} aria-hidden="true" /><strong>API Node.js</strong><small>Express</small></div>
          <div className="bloc"><Waypoints size={20} aria-hidden="true" /><strong>mongos</strong><small>routeur du cluster</small></div>
          <div className="colonne"><div className="bloc"><Settings2 size={20} aria-hidden="true" /><strong>cfgRS</strong><small>serveurs de configuration</small></div>
            {etat.shards.map(s => <div className="bloc" key={s.nom}><HardDrive size={20} aria-hidden="true" /><strong>{s.nom}</strong><small>{s.membres} membres répliqués</small></div>)}</div>
          <div className="bloc file"><RefreshCw size={20} aria-hidden="true" /><strong>File de synchronisation</strong><small>{nombre(etat.sync.enAttente)} en attente</small></div>
          <div className={`bloc neo ${etat.neo4jDisponible ? "" : "absent"}`}><Waypoints size={20} aria-hidden="true" /><strong>Neo4j</strong><small>{etat.neo4jDisponible ? "disponible" : "indisponible"}</small></div>
        </div>
      </article>
      <div className="deux">
        {etat.shards.map(s => <article className="panneau" key={s.nom}>
          <h2>{s.nom} <span className="source">{s.membres} membres</span></h2>
          <div className="jauge"><i style={{ width: `${s.visites / total * 100}%` }} /></div>
          <small>{nombre(s.visites)} visites ({Math.round(s.visites / total * 100)} %) — clé visiteurId hachée</small>
        </article>)}
      </div>
      <article className="panneau">
        <h2>Cohérence des deux bases <Source base="MongoDB" /> <Source base="Neo4j" /></h2>
        <p className={`etat ${coherent ? "bon" : "attention"}`}>{coherent ? <CircleCheck size={17} aria-hidden="true" /> : <TriangleAlert size={17} aria-hidden="true" />}{coherent ? "Le graphe correspond à MongoDB." : "Écart détecté : normal tant que des opérations sont en attente."} {etat.sync.enAttente} opération(s) en attente.</p>
        <div className="defilement"><table>
          <thead><tr><th>Élément</th><th>MongoDB</th><th>Neo4j</th></tr></thead>
          <tbody>{etat.coherence.map(l => <tr key={l.element}><td>{l.element}</td><td data-titre="MongoDB">{nombre(l.mongodb)}</td><td data-titre="Neo4j" className={l.mongodb === l.neo4j ? "" : "ecart"}>{l.neo4j === null ? "—" : nombre(l.neo4j)}</td></tr>)}</tbody>
        </table></div>
      </article>
      <article className="panneau">
        <h2>Suivi de la synchronisation</h2><p className="aide">Une opération en échec est réessayée {etat.sync.essaisMax} fois, avec une attente de plus en plus longue, puis mise de côté sans bloquer les autres.</p>
        <dl className="mini quatre"><div><dt>En attente</dt><dd>{nombre(etat.sync.enAttente)}</dd></div><div><dt>À réessayer</dt><dd>{nombre(etat.sync.aReprendre)}</dd></div><div><dt>Abandonnées</dt><dd className={etat.sync.echecs ? "ecart" : ""}>{nombre(etat.sync.echecs)}</dd></div><div><dt>Retard</dt><dd>{nombre(etat.sync.retardSecondes)} s</dd></div></dl>
        <p className="aide">Dernière réussite : {afficherMoment(etat.sync.derniereReussite)}. {nombre(etat.sync.reussies7Jours)} opérations réussies gardées en historique (7 jours au maximum).</p>
        {etat.sync.panne && <p className="alerte">Neo4j injoignable depuis {afficherMoment(etat.sync.panne.depuis)} : {etat.sync.panne.message}</p>}
        {etat.sync.erreurs.length > 0 && <><div className="defilement"><table><thead><tr><th>Version</th><th>Élément</th><th>État</th><th>Essais</th><th>Erreur</th></tr></thead>
          <tbody>{etat.sync.erreurs.map(e => <tr key={e._id}><td>{e.version}</td><td data-titre="Élément">{e.typeEntite}</td><td data-titre="État">{e.etat === "echec" ? "abandonnée" : "à réessayer"}</td><td data-titre="Essais">{e.tentatives}</td><td data-titre="Erreur">{e.erreur}</td></tr>)}</tbody></table></div>
          <button className="secondaire" onClick={relancer}><RotateCcw size={16} aria-hidden="true" />Relancer ces opérations</button></>}
      </article>
      <article className="panneau">
        <h2>Effet des index</h2>
        <p className="aide">Mesure avec explain() sur le visiteur le plus actif.</p>
        <button className="secondaire" onClick={mesurer}><Gauge size={16} aria-hidden="true" />Lancer la comparaison</button>
        {mesures && <div className="defilement"><table>
          <thead><tr><th>Requête</th><th>Index</th><th>Résultats</th><th>Documents examinés</th><th>Shards</th><th>Durée</th></tr></thead>
          <tbody>{mesures.map(m => <tr key={m.requete + m.etat}><td>{m.requete}</td><td>{m.etat}</td><td>{nombre(m.resultats)}</td><td><span className="mesure"><i style={{ width: `${Math.max(1, m.documentsExamines / Math.max(...mesures.map(x => x.documentsExamines)) * 100)}%` }} /></span>{nombre(m.documentsExamines)}</td><td>{m.shardsInterroges}</td><td>{m.ms} ms</td></tr>)}</tbody>
        </table></div>}
      </article>
    </div>
    {confirmation && <Modal titre="Reconstruire le graphe" onFermer={() => setConfirmation(false)}>
      <p>Le graphe Neo4j est effacé puis reconstruit à partir de MongoDB. Les suggestions seront incomplètes pendant quelques minutes.</p>
      <footer><button className="secondaire" onClick={() => setConfirmation(false)}>Annuler</button><button onClick={reconstruire}>Reconstruire</button></footer>
    </Modal>}
  </>;
}
