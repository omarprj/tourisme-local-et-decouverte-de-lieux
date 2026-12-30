import { useEffect, useState } from "react";
import { MapPin, Navigation, Star } from "lucide-react";
import { afficherDate, api } from "./api.js";
import { Couverture, PuceCategorie, apparence } from "./categories.jsx";
import { RepartitionNotes } from "./charts.jsx";
import { Chargement, Etoiles, Panneau, Source, Vide, useNotifier } from "./ui.jsx";

// Fiche d'un lieu : statistiques MongoDB et voisins trouvés dans Neo4j.
export default function FicheLieu({ id, onFermer, onOuvrir }) {
  const notifier = useNotifier();
  const [donnees, setDonnees] = useState(null);
  useEffect(() => {
    let actif = true;
    setDonnees(null);
    Promise.all([api(`/lieux/${id}/fiche`), api("/categories"), api("/dashboard/neo4j", { method: "POST", body: { lieuId: id } })])
      .then(r => actif && setDonnees(r)).catch(e => { notifier(e.message, "erreur"); onFermer(); });
    return () => { actif = false; };
  }, [id]);
  if (!donnees) return <Panneau titre="Fiche du lieu" onFermer={onFermer}><Chargement /></Panneau>;
  const [{ lieu, visites, moyenne, parNote, recentes }, categories, voisins] = donnees;
  const categorie = categories.find(c => c._id === lieu.categorieId)?.nom;
  return <Panneau titre={lieu.nom} onFermer={onFermer} entete={<Couverture categorie={categorie} haute />}>
    <p className="lieu-meta"><PuceCategorie nom={categorie} /><span><MapPin size={14} aria-hidden="true" />{lieu.ville}</span></p>
    {lieu.description && <p className="description">{lieu.description}</p>}
    {lieu.source && <p className="credit">Fiche : {lieu.source}{lieu.source === "Wikipédia" ? " (CC BY-SA 4.0)" : ""}</p>}
    {lieu.latitude != null && <a className="bouton secondaire" href={`#carte/${lieu._id}`} onClick={onFermer}><Navigation size={16} aria-hidden="true" />Voir sur la carte</a>}
    <h3>Avis des visiteurs <Source base="MongoDB" /></h3>
    {visites ? <div className="avis"><div className="score"><strong>{moyenne.toFixed(1).replace(".", ",")}</strong><Etoiles note={moyenne} /><small>{visites.toLocaleString("fr-FR")} visite(s)</small></div><RepartitionNotes parNote={parNote} /></div> : <Vide>Aucune visite enregistrée.</Vide>}
    <h3>À proximité <Source base="Neo4j" /></h3>
    {!voisins.neo4jDisponible ? <p className="alerte">{voisins.message}</p>
      : voisins.lieuxProches.length ? <ul className="liste">{voisins.lieuxProches.slice(0, 8).map(v => {
        const { Icone, couleur } = apparence(v.categorie);
        return <li key={v.id}><button type="button" className="ligne" onClick={() => onOuvrir(v.id)}><span className="pastille" style={{ "--teinte": couleur }}><Icone size={16} aria-hidden="true" /></span><span><strong>{v.nom}</strong><small>{v.categorie}</small></span><span className="puce">{v.distance} lien{v.distance > 1 ? "s" : ""}</span></button></li>;
      })}</ul> : <Vide>Aucune proximité déclarée.</Vide>}
    <h3>Dernières visites</h3>
    {recentes.length ? <ul className="liste">{recentes.map(r => <li key={r.id}><div><strong>{r.visiteur}</strong><small>{afficherDate(r.date)}</small></div><span className="note"><Star size={14} fill="currentColor" aria-hidden="true" />{r.note} / 5</span></li>)}</ul> : <Vide>Aucune visite.</Vide>}
  </Panneau>;
}
