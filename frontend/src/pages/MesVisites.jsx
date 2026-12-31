import { useState } from "react";
import { afficherDate, afficherNote, api, session } from "../api.js";
import { CHAMPS_VISITE } from "../FicheLieu.jsx";
import { Chargement, Confirmation, Entete, Etoiles, Formulaire, Pages, Vide, useDonnees, useNotifier } from "../ui.jsx";
import { Pencil, Trash2 } from "lucide-react";
import { PuceCategorie } from "../categories.jsx";

function Historique({ ouvrirLieu }) {
  const notifier = useNotifier();
  const [page, setPage] = useState(1);
  const [donnees, recharger] = useDonnees(`/moi/visites?page=${page}&limite=12`);
  const [edition, setEdition] = useState(null);
  const [suppression, setSuppression] = useState(null);
  if (!donnees) return <Chargement />;
  const [r] = donnees;
  return <>
    <dl className="mini"><div><dt>Visites</dt><dd>{r.total}</dd></div><div><dt>Lieux différents</dt><dd>{r.lieuxDistincts}</dd></div><div><dt>Note moyenne</dt><dd>{afficherNote(r.noteMoyenne)}</dd></div></dl>
    <div className="panneau tableau">{!r.elements.length ? <Vide>Ouvrez la fiche d’un lieu et choisissez « J’ai visité ce lieu ».</Vide> : <ul className="visites">{r.elements.map(v => <li key={v._id}>
      <div><button className="lien-texte" onClick={() => ouvrirLieu(v.lieuId)}><strong>{v.lieu?.nom}</strong></button><small>{v.lieu?.ville} · {afficherDate(v.date)}</small>{v.commentaire && <p>« {v.commentaire} »</p>}</div>
      <PuceCategorie nom={v.lieu?.categorie} /><Etoiles note={v.note} />
      <div className="actions-ligne"><button className="discret" onClick={() => setEdition({ _id: v._id, date: v.date.slice(0, 10), note: String(v.note) })}><Pencil size={15} aria-hidden="true" />Modifier</button><button className="discret rouge" onClick={() => setSuppression(v)}><Trash2 size={15} aria-hidden="true" />Supprimer</button></div>
    </li>)}</ul>}<Pages {...r} onPage={setPage} /></div>
    {edition && <Formulaire titre="Modifier ma visite" champs={CHAMPS_VISITE()} initial={edition} onFermer={() => setEdition(null)} onValider={async v => { await api(`/moi/visites/${edition._id}`, { method: "PATCH", body: { date: v.date, note: Number(v.note) } }); notifier("Visite modifiée."); recharger(); }} />}
    {suppression && <Confirmation message={`Supprimer votre visite de « ${suppression.lieu?.nom} » ? Si c’est la seule, votre commentaire disparaît aussi.`} onFermer={() => setSuppression(null)} onConfirmer={async () => { await api(`/moi/visites/${suppression._id}`, { method: "DELETE" }); notifier("Visite supprimée."); r.elements.length === 1 && page > 1 ? setPage(page - 1) : recharger(); }} />}
  </>;
}

export default function MesVisites({ ouvrirLieu }) {
  return <><Entete titre="Mes visites" texte="Vos notes servent à calculer vos recommandations." />
    {session.compte().visiteurId ? <Historique ouvrirLieu={ouvrirLieu} /> : <p className="alerte">Confirmez votre e-mail depuis <a href="#profil">votre profil</a> pour retrouver votre historique.</p>}</>;
}
