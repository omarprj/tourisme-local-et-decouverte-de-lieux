import { useCallback, useEffect, useState } from "react";
import { CalendarPlus, Clock, Flag, Globe, Info, MapPin, Navigation, Pencil, Phone, Share2, Star, Trash2 } from "lucide-react";
import { afficherDate, api, jourLocal, session } from "./api.js";
import { Couverture, PuceCategorie, apparence } from "./categories.jsx";
import { RepartitionNotes } from "./charts.jsx";
import { BoutonFavori } from "./favoris.jsx";
import { Chargement, Etoiles, Formulaire, Panneau, Source, Vide, useNotifier } from "./ui.jsx";

const NOTES = [[5, "5 : excellent"], [4, "4 : très bien"], [3, "3 : correct"], [2, "2 : décevant"], [1, "1 : à éviter"]].map(([n, t]) => [String(n), t]);
export const CHAMPS_VISITE = () => [
  { nom: "date", libelle: "Date de la visite", type: "date", max: jourLocal() },
  { nom: "note", libelle: "Votre note", options: NOTES }
];
const TYPES = [["ferme", "Le lieu est fermé"], ["incorrect", "Une information est incorrecte"], ["position", "La position est mauvaise"], ["autre", "Autre problème"]];
const lienSur = url => /^https?:\/\//i.test(url ?? "") ? url : null;

function Avis({ lieuId, version, onModifier, onChange }) {
  const notifier = useNotifier();
  const [avis, setAvis] = useState(null);
  const [page, setPage] = useState(1);
  useEffect(() => { api(`/lieux/${lieuId}/avis?limite=5&page=${page}`).then(r => setAvis(a => page === 1 ? r : { ...r, elements: [...a.elements, ...r.elements] })).catch(e => notifier(e.message, "erreur")); }, [lieuId, version, page]);
  if (!avis) return <Chargement />;
  if (!avis.total) return <Vide>Aucun commentaire pour le moment.</Vide>;
  async function retirer() {
    try { await api(`/lieux/${lieuId}/avis`, { method: "DELETE" }); notifier("Commentaire retiré."); setPage(1); onChange(); }
    catch (e) { notifier(e.message, "erreur"); }
  }
  return <><ul className="commentaires">{avis.elements.map(a => <li key={a.id}>
    <header><strong>{a.auteur}</strong>{a.note && <Etoiles note={a.note} />}<small>{afficherDate(a.date)}</small></header>
    <p>{a.commentaire}</p>{a.masque && <small className="erreur">Masqué par la modération</small>}
    {a.leMien && <div className="actions-ligne"><button className="discret" onClick={() => onModifier(a.commentaire)}><Pencil size={14} aria-hidden="true" />Modifier</button><button className="discret rouge" onClick={retirer}><Trash2 size={14} aria-hidden="true" />Retirer</button></div>}
  </li>)}</ul>{page < avis.pages && <button className="secondaire" onClick={() => setPage(page + 1)}>Voir plus de commentaires</button>}</>;
}

// Fiche d'un lieu : informations, statistiques MongoDB, commentaires et voisins trouvés dans Neo4j.
export default function FicheLieu({ id, onFermer, onOuvrir }) {
  const notifier = useNotifier();
  const [donnees, setDonnees] = useState(null);
  const [version, setVersion] = useState(0);
  const [fenetre, setFenetre] = useState(null);
  useEffect(() => { setDonnees(null); }, [id]);
  useEffect(() => {
    let actif = true;
    Promise.all([api(`/lieux/${id}/fiche`), api("/categories"), api("/dashboard/neo4j", { method: "POST", body: { lieuId: id } })])
      .then(r => actif && setDonnees(r)).catch(e => { if (actif) { notifier(e.message, "erreur"); onFermer(); } });
    return () => { actif = false; };
  }, [id, version]);
  const actualiser = useCallback(() => setVersion(v => v + 1), []);
  if (!donnees) return <Panneau titre="Fiche du lieu" onFermer={onFermer}><Chargement /></Panneau>;
  const [{ lieu, visites, moyenne, parNote, recentes }, categories, voisins] = donnees;
  const categorie = categories.find(c => c._id === lieu.categorieId)?.nom;
  const photo = lieu.photos?.[0];
  const visiteur = Boolean(session.compte()?.visiteurId);
  const pratiques = [
    [MapPin, "Adresse", lieu.adresse], [Clock, "Horaires", lieu.horaires],
    [Phone, "Téléphone", lieu.telephone && <a href={`tel:${lieu.telephone.replace(/[^\d+]/g, "")}`}>{lieu.telephone}</a>],
    [Globe, "Site web", lienSur(lieu.siteWeb) && <a href={lieu.siteWeb} target="_blank" rel="noopener noreferrer">{new URL(lieu.siteWeb).hostname.replace(/^www\./, "")}</a>],
    [Info, "À savoir", lieu.infosPratiques],
    [Navigation, "GPS", lieu.latitude != null && `${lieu.latitude}, ${lieu.longitude}`]
  ].filter(([, , v]) => v);

  async function partager() {
    const url = `${window.location.origin}/#lieu/${lieu._id}`;
    try {
      if (navigator.share) return await navigator.share({ title: lieu.nom, text: `${lieu.nom}, ${lieu.ville}`, url });
      await navigator.clipboard.writeText(url);
      notifier("Lien copié.");
    } catch (e) {
      if (e.name !== "AbortError") window.prompt("Copiez ce lien :", url);
    }
  }
  const visiter = async v => {
    await api("/moi/visites", { method: "POST", body: { lieuId: lieu._id, date: v.date, note: Number(v.note), commentaire: v.commentaire } });
    notifier("Visite enregistrée. Vos recommandations vont en tenir compte.");
    actualiser();
  };
  const commenter = async v => { await api(`/lieux/${lieu._id}/avis`, { method: "PUT", body: v }); notifier("Commentaire publié."); actualiser(); };
  const signaler = async v => notifier((await api("/signalements", { method: "POST", body: { lieuId: lieu._id, ...v } })).message);
  const champTexte = facultatif => ({ nom: "commentaire", libelle: facultatif ? "Commentaire (facultatif, public)" : "Commentaire public", type: "textarea", maxLength: 1000, facultatif });

  return <Panneau titre={lieu.nom} onFermer={onFermer} entete={<Couverture categorie={categorie} haute photo={photo} />}>
    {photo && <p className="credit">Photo : {lienSur(photo.page) ? <a href={photo.page} target="_blank" rel="noopener noreferrer">{photo.auteur || "source"}</a> : photo.auteur || "auteur non précisé"}{photo.licence && ` (${photo.licence})`}</p>}
    <p className="lieu-meta"><PuceCategorie nom={categorie} /><span><MapPin size={14} aria-hidden="true" />{lieu.ville}</span></p>
    <div className="barre-actions">
      {visiteur && <button onClick={() => setFenetre({ type: "visite" })}><CalendarPlus size={16} aria-hidden="true" />J’ai visité ce lieu</button>}
      <BoutonFavori id={lieu._id} nom={lieu.nom} texte />
      <button className="secondaire" onClick={partager}><Share2 size={16} aria-hidden="true" />Partager</button>
      {lieu.latitude != null && <a className="bouton secondaire" href={`#carte/${lieu._id}`} onClick={onFermer}><Navigation size={16} aria-hidden="true" />Carte</a>}
    </div>
    {lieu.description && <p className="description">{lieu.description}</p>}
    {lieu.source && <p className="credit">Description : {lieu.source}{lieu.source === "Wikipédia" ? " (CC BY-SA 4.0)" : ""}</p>}
    {pratiques.length > 0 && <><h3>Informations pratiques</h3><dl className="pratiques">{pratiques.map(([Icone, libelle, valeur]) => <div key={libelle}><dt><Icone size={15} aria-hidden="true" />{libelle}</dt><dd>{valeur}</dd></div>)}</dl>
      {lieu.sourceInfos && <p className="credit">Source : {lieu.sourceInfos}. Vérifiez les horaires avant de vous déplacer.</p>}</>}
    <h3>Notes des visiteurs <Source base="MongoDB" /></h3>
    {visites ? <div className="avis"><div className="score"><strong>{moyenne.toFixed(1).replace(".", ",")}</strong><Etoiles note={moyenne} /><small>{visites.toLocaleString("fr-FR")} visite(s)</small></div><RepartitionNotes parNote={parNote} /></div> : <Vide>Aucune visite enregistrée.</Vide>}
    <h3>Commentaires</h3>
    <Avis key={`${id}-${version}`} lieuId={id} version={version} onModifier={commentaire => setFenetre({ type: "avis", commentaire })} onChange={actualiser} />
    <h3>À proximité <Source base="Neo4j" /></h3>
    {!voisins.neo4jDisponible ? <p className="alerte">{voisins.message}</p>
      : voisins.lieuxProches.length ? <ul className="liste">{voisins.lieuxProches.slice(0, 8).map(v => {
        const { Icone, couleur } = apparence(v.categorie);
        return <li key={v.id}><button type="button" className="ligne" onClick={() => onOuvrir(v.id)}><span className="pastille" style={{ "--teinte": couleur }}><Icone size={16} aria-hidden="true" /></span><span><strong>{v.nom}</strong><small>{v.categorie}</small></span><span className="puce">{v.distance} lien{v.distance > 1 ? "s" : ""}</span></button></li>;
      })}</ul> : <Vide>Aucune proximité déclarée.</Vide>}
    <h3>Dernières visites</h3>
    {recentes.length ? <ul className="liste">{recentes.map(r => <li key={r.id}><div><strong>{r.visiteur}</strong><small>{afficherDate(r.date)}</small></div><span className="note"><Star size={14} fill="currentColor" aria-hidden="true" />{r.note} / 5</span></li>)}</ul> : <Vide>Aucune visite.</Vide>}
    <p className="signaler"><button className="discret" onClick={() => setFenetre({ type: "signaler" })}><Flag size={14} aria-hidden="true" />Signaler un problème sur ce lieu</button></p>
    {fenetre?.type === "visite" && <Formulaire titre={`Ma visite : ${lieu.nom}`} initial={{ date: jourLocal() }} champs={[...CHAMPS_VISITE(), champTexte(true)]} onValider={visiter} onFermer={() => setFenetre(null)} />}
    {fenetre?.type === "avis" && <Formulaire titre="Modifier mon commentaire" initial={fenetre} champs={[champTexte(false)]} onValider={commenter} onFermer={() => setFenetre(null)} />}
    {fenetre?.type === "signaler" && <Formulaire titre="Signaler un problème" bouton="Envoyer" texte="L’administrateur vérifiera votre signalement et vous serez prévenu." champs={[{ nom: "type", libelle: "Problème", options: TYPES }, { nom: "message", libelle: "Précisions (facultatif)", type: "textarea", maxLength: 500, facultatif: true }]} onValider={signaler} onFermer={() => setFenetre(null)} />}
  </Panneau>;
}
