import { useEffect, useState } from "react";
import { Compass, Plus } from "lucide-react";
import { afficherDate, api } from "../api.js";
import { PuceCategorie } from "../categories.jsx";
import { Actions, Avatar, Chargement, Confirmation, Entete, Etoiles, Formulaire, Panneau, Source, Tableau, Vide, useDonnees, useNotifier } from "../ui.jsx";

const CHAMPS = [{ nom: "nom", libelle: "Nom" }, { nom: "email", libelle: "E-mail", type: "email" }];

function Fiche({ visiteur, onFermer, ouvrirLieu }) {
  const notifier = useNotifier();
  const [donnees, setDonnees] = useState(null);
  useEffect(() => {
    Promise.all([
      api(`/visites?visiteurId=${visiteur._id}`), api("/lieux"), api("/categories"),
      api("/dashboard/neo4j", { method: "POST", body: { visiteurId: visiteur._id } })
    ]).then(setDonnees).catch(e => notifier(e.message, "erreur"));
  }, [visiteur._id]);
  if (!donnees) return <Panneau titre={visiteur.nom} onFermer={onFermer}><Chargement /></Panneau>;
  const [visites, lieux, categories, decouvertes] = donnees;
  const lieu = id => lieux.find(l => l._id === id);
  // Préférences : note de la visite la plus récente de chaque lieu (les visites sont triées).
  const dernieres = new Map();
  visites.forEach(v => { if (!dernieres.has(v.lieuId)) dernieres.set(v.lieuId, v); });
  const appreciees = [...new Set([...dernieres.values()].filter(v => v.note >= 4)
    .map(v => categories.find(c => c._id === lieu(v.lieuId)?.categorieId)?.nom).filter(Boolean))];
  const moyenne = visites.length ? visites.reduce((t, v) => t + v.note, 0) / visites.length : null;
  return <Panneau titre={visiteur.nom} onFermer={onFermer} entete={<div className="profil"><Avatar nom={visiteur.nom} grand /></div>}>
    <p className="aide">{visiteur.email}</p>
    <dl className="mini"><div><dt>Visites</dt><dd>{visites.length}</dd></div><div><dt>Lieux distincts</dt><dd>{dernieres.size}</dd></div><div><dt>Note moyenne</dt><dd>{moyenne === null ? "—" : moyenne.toFixed(1).replace(".", ",")}</dd></div></dl>
    <a className="bouton" href={`#decouvertes/${visiteur._id}`} onClick={onFermer}><Compass size={16} aria-hidden="true" />Voir toutes ses découvertes</a>
    <h3>Catégories appréciées</h3>
    {appreciees.length ? <div className="puces">{appreciees.map(n => <PuceCategorie nom={n} key={n} />)}</div> : <Vide>Aucune catégorie notée 4 ou 5 pour le moment.</Vide>}
    <h3>Suggestions de lieux <Source base="Neo4j" /></h3>
    {!decouvertes.neo4jDisponible ? <p className="alerte">{decouvertes.message}</p>
      : decouvertes.suggestions.length ? <ul className="liste">{decouvertes.suggestions.slice(0, 5).map(s => <li key={s.id}><button type="button" className="ligne" onClick={() => ouvrirLieu(s.id)}><span><strong>{s.nom}</strong><small>{s.categorie} · {s.ville} — parce que « {s.parceQue.join(" » et « ")} » a plu</small></span></button></li>)}</ul>
        : <Vide>Aucun lieu non visité ne correspond à ses préférences.</Vide>}
    <h3>Historique des visites ({visites.length})</h3>
    {visites.length ? <ul className="liste">{visites.map(v => <li key={v._id}><div><strong>{lieu(v.lieuId)?.nom}</strong><small>{afficherDate(v.date)}</small></div><Etoiles note={v.note} /></li>)}</ul> : <Vide>Aucune visite enregistrée.</Vide>}
  </Panneau>;
}

export default function Visiteurs({ id, ouvrirLieu }) {
  const notifier = useNotifier();
  const [donnees, recharger] = useDonnees("/visiteurs", "/visiteurs/activite");
  const [edition, setEdition] = useState(null);
  const [suppression, setSuppression] = useState(null);
  const [fiche, setFiche] = useState(null);
  // Ouverture directe depuis la recherche globale : #visiteurs/identifiant.
  useEffect(() => { const v = id && donnees?.[0].find(x => x._id === id); if (v) setFiche(v); }, [id, donnees]);
  const fermer = () => { setFiche(null); if (id) window.location.hash = "visiteurs"; };
  const activite = new Map((donnees?.[1] ?? []).map(a => [a._id, a]));
  async function enregistrer(valeurs) {
    await api(edition._id ? `/visiteurs/${edition._id}` : "/visiteurs", { method: edition._id ? "PATCH" : "POST", body: valeurs });
    notifier(edition._id ? "Visiteur modifié." : "Visiteur ajouté.");
    recharger();
  }
  return <>
    <Entete titre="Visiteurs" texte="Profils, historiques, catégories appréciées et suggestions."><button onClick={() => setEdition({})}><Plus size={17} aria-hidden="true" />Nouveau visiteur</button></Entete>
    {!donnees ? <Chargement /> : <Tableau lignes={donnees[0]} vide="Aucun visiteur." onLigne={setFiche} colonnes={[
      ["Visiteur", v => <span className="personne"><Avatar nom={v.nom} /><span><strong>{v.nom}</strong><small>{v.email}</small></span></span>, v => `${v.nom} ${v.email}`],
      ["Visites", v => activite.get(v._id)?.visites ?? 0],
      ["Note moyenne", v => activite.has(v._id) ? <span className="note"><Etoiles note={activite.get(v._id).moyenne} />{activite.get(v._id).moyenne.toFixed(1).replace(".", ",")}</span> : "—"],
      ["Dernière visite", v => activite.has(v._id) ? afficherDate(activite.get(v._id).derniere) : "—"],
      ["Actions", v => <Actions onModifier={() => setEdition(v)} onSupprimer={() => setSuppression(v)}><button className="discret" onClick={() => setFiche(v)}>Consulter</button></Actions>]
    ]} />}
    {edition && <Formulaire titre={edition._id ? "Modifier le visiteur" : "Nouveau visiteur"} champs={CHAMPS} initial={edition} onValider={enregistrer} onFermer={() => setEdition(null)} />}
    {suppression && <Confirmation message={`Supprimer ${suppression.nom} ?`} onFermer={() => setSuppression(null)} onConfirmer={async () => { await api(`/visiteurs/${suppression._id}`, { method: "DELETE" }); notifier("Visiteur supprimé."); recharger(); }} />}
    {fiche && <Fiche visiteur={fiche} onFermer={fermer} ouvrirLieu={ouvrirLieu} />}
  </>;
}
