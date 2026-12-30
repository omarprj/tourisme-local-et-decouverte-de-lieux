import { useState } from "react";
import { Plus } from "lucide-react";
import { afficherDate, api, jourLocal } from "../api.js";
import { Actions, Avatar, Chargement, Confirmation, Entete, Etoiles, Formulaire, Tableau, useDonnees, useNotifier } from "../ui.jsx";

const NOTES = [5, 4, 3, 2, 1].map(n => [String(n), `${n} / 5`]);

export default function Visites({ ouvrirLieu }) {
  const notifier = useNotifier();
  const [visiteurId, setVisiteurId] = useState("");
  const [donnees, recharger] = useDonnees(`/visites?visiteurId=${visiteurId}`, "/visiteurs", "/lieux");
  const [edition, setEdition] = useState(null);
  const [suppression, setSuppression] = useState(null);
  if (!donnees) return <Chargement />;
  const [visites, visiteurs, lieux] = donnees;
  const noms = new Map([...visiteurs, ...lieux].map(x => [x._id, x.nom]));

  const champsDateNote = [
    { nom: "date", libelle: "Date de la visite", type: "date", max: jourLocal() },
    { nom: "note", libelle: "Note", options: NOTES }
  ];
  const champs = edition?._id ? champsDateNote : [
    { nom: "visiteurId", libelle: "Visiteur", options: visiteurs.map(v => [v._id, v.nom]) },
    { nom: "lieuId", libelle: "Lieu", options: lieux.map(l => [l._id, `${l.nom} — ${l.ville}`]) },
    ...champsDateNote
  ];
  async function enregistrer(valeurs) {
    const body = { ...valeurs, note: Number(valeurs.note) };
    await api(edition._id ? `/visites/${edition._id}` : "/visites", { method: edition._id ? "PATCH" : "POST", body });
    notifier(edition._id ? "Visite corrigée." : "Visite enregistrée.");
    recharger();
  }

  return <>
    <Entete titre="Visites" texte="Enregistrer, corriger ou supprimer les visites. Pour changer le visiteur ou le lieu, supprimez puis ressaisissez.">
      <button onClick={() => setEdition({ visiteurId, date: jourLocal() })}><Plus size={17} aria-hidden="true" />Nouvelle visite</button>
    </Entete>
    <Tableau lignes={visites} vide="Aucune visite." recherche={false}
      filtres={<><select aria-label="Visiteur" value={visiteurId} onChange={e => setVisiteurId(e.target.value)}><option value="">200 dernières visites</option>{visiteurs.map(v => <option key={v._id} value={v._id}>{v.nom}</option>)}</select></>}
      colonnes={[
        ["Date", v => afficherDate(v.date)],
        ["Visiteur", v => <span className="personne"><Avatar nom={noms.get(v.visiteurId) ?? "?"} /><strong>{noms.get(v.visiteurId)}</strong></span>],
        ["Lieu", v => <button className="lien-texte" onClick={() => ouvrirLieu(v.lieuId)}>{noms.get(v.lieuId)}</button>],
        ["Note", v => <Etoiles note={v.note} />],
        ["Actions", v => <Actions onModifier={() => setEdition({ _id: v._id, date: v.date.slice(0, 10), note: String(v.note) })} onSupprimer={() => setSuppression(v)} />]
      ]} />
    {edition && <Formulaire titre={edition._id ? "Corriger la visite" : "Nouvelle visite"} champs={champs} initial={edition} onValider={enregistrer} onFermer={() => setEdition(null)} />}
    {suppression && <Confirmation message={`Supprimer la visite de ${noms.get(suppression.visiteurId)} du ${afficherDate(suppression.date)} ?`} onFermer={() => setSuppression(null)} onConfirmer={async () => { await api(`/visites/${suppression._id}`, { method: "DELETE" }); notifier("Visite supprimée."); recharger(); }} />}
  </>;
}
