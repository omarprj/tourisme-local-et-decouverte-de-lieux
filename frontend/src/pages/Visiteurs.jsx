import { useEffect, useState } from "react";
import { afficherDate, api } from "../api.js";
import { Actions, Chargement, Confirmation, Entete, Etoiles, Formulaire, Modal, Tableau, Vide, useDonnees, useNotifier } from "../ui.jsx";

const CHAMPS = [{ nom: "nom", libelle: "Nom" }, { nom: "email", libelle: "E-mail", type: "email" }];

function Fiche({ visiteur, onFermer }) {
  const notifier = useNotifier();
  const [donnees, setDonnees] = useState(null);
  useEffect(() => {
    Promise.all([
      api(`/visites?visiteurId=${visiteur._id}`), api("/lieux"), api("/categories"),
      api("/dashboard/neo4j", { method: "POST", body: { visiteurId: visiteur._id } })
    ]).then(setDonnees).catch(e => notifier(e.message, "erreur"));
  }, [visiteur._id]);
  if (!donnees) return <Modal titre={visiteur.nom} onFermer={onFermer} large><Chargement /></Modal>;
  const [visites, lieux, categories, decouvertes] = donnees;
  const lieu = id => lieux.find(l => l._id === id);
  // Préférences : note de la visite la plus récente de chaque lieu (les visites sont triées).
  const dernieres = new Map();
  visites.forEach(v => { if (!dernieres.has(v.lieuId)) dernieres.set(v.lieuId, v); });
  const appreciees = [...new Set([...dernieres.values()].filter(v => v.note >= 4)
    .map(v => categories.find(c => c._id === lieu(v.lieuId)?.categorieId)?.nom).filter(Boolean))];
  return <Modal titre={visiteur.nom} onFermer={onFermer} large>
    <h3>Catégories appréciées</h3>
    {appreciees.length ? <div className="puces">{appreciees.map(n => <span className="puce" key={n}>{n}</span>)}</div> : <Vide>Aucune catégorie notée 4 ou 5 pour le moment.</Vide>}
    <h3>Suggestions de lieux <span className="source neo4j">Neo4j</span></h3>
    {!decouvertes.neo4jDisponible ? <p className="alerte">{decouvertes.message}</p>
      : decouvertes.suggestions.length ? <ul className="liste">{decouvertes.suggestions.slice(0, 8).map(s => <li key={s.id}><div><strong>{s.nom}</strong><small>{s.categorie} · {s.ville} — parce que « {s.parceQue.join(" » et « ")} » a plu</small></div></li>)}</ul>
        : <Vide>Aucun lieu non visité ne correspond à ses préférences.</Vide>}
    <h3>Historique des visites ({visites.length})</h3>
    {visites.length ? <ul className="liste">{visites.map(v => <li key={v._id}><div><strong>{lieu(v.lieuId)?.nom}</strong><small>{afficherDate(v.date)}</small></div><Etoiles note={v.note} /></li>)}</ul> : <Vide>Aucune visite enregistrée.</Vide>}
  </Modal>;
}

export default function Visiteurs() {
  const notifier = useNotifier();
  const [donnees, recharger] = useDonnees("/visiteurs");
  const [edition, setEdition] = useState(null);
  const [suppression, setSuppression] = useState(null);
  const [fiche, setFiche] = useState(null);
  async function enregistrer(valeurs) {
    await api(edition._id ? `/visiteurs/${edition._id}` : "/visiteurs", { method: edition._id ? "PATCH" : "POST", body: valeurs });
    notifier(edition._id ? "Visiteur modifié." : "Visiteur ajouté.");
    recharger();
  }
  return <>
    <Entete titre="Visiteurs" texte="Profils, historiques, catégories appréciées et suggestions."><button onClick={() => setEdition({})}>Nouveau visiteur</button></Entete>
    {!donnees ? <Chargement /> : <Tableau lignes={donnees[0]} vide="Aucun visiteur." colonnes={[
      ["Nom", v => <strong>{v.nom}</strong>, v => v.nom],
      ["E-mail", v => v.email, v => v.email],
      ["Actions", v => <Actions onModifier={() => setEdition(v)} onSupprimer={() => setSuppression(v)}><button className="discret" onClick={() => setFiche(v)}>Consulter</button></Actions>]
    ]} />}
    {edition && <Formulaire titre={edition._id ? "Modifier le visiteur" : "Nouveau visiteur"} champs={CHAMPS} initial={edition} onValider={enregistrer} onFermer={() => setEdition(null)} />}
    {suppression && <Confirmation message={`Supprimer ${suppression.nom} ?`} onFermer={() => setSuppression(null)} onConfirmer={async () => { await api(`/visiteurs/${suppression._id}`, { method: "DELETE" }); notifier("Visiteur supprimé."); recharger(); }} />}
    {fiche && <Fiche visiteur={fiche} onFermer={() => setFiche(null)} />}
  </>;
}
