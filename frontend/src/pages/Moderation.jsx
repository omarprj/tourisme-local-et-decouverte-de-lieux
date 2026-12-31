import { useState } from "react";
import { Check, Eye, EyeOff, Flag, MessageSquareText, X } from "lucide-react";
import { afficherDate, api } from "../api.js";
import { Chargement, Entete, Etoiles, Pages, Vide, useDonnees, useNotifier } from "../ui.jsx";

const TYPES = { ferme: "Lieu fermé", incorrect: "Information incorrecte", position: "Mauvaise position", autre: "Autre problème" };
const STATUTS = { nouveau: "À traiter", traite: "Traité", rejete: "Sans suite" };

function useAction(recharger) {
  const notifier = useNotifier();
  return async (url, body, message) => {
    try { await api(url, { method: "PATCH", body }); notifier(message); recharger(); } catch (e) { notifier(e.message, "erreur"); }
  };
}

function Signalements({ ouvrirLieu }) {
  const [statut, setStatut] = useState("nouveau");
  const [page, setPage] = useState(1);
  const [donnees, recharger] = useDonnees(`/signalements?${new URLSearchParams({ statut, page, limite: 12 })}`);
  const agir = useAction(recharger);
  const r = donnees?.[0];
  return <div className="panneau tableau">
    <div className="outils"><select aria-label="Statut" value={statut} onChange={e => { setStatut(e.target.value); setPage(1); }}><option value="">Tous</option>{Object.entries(STATUTS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></div>
    {!r ? <Chargement /> : !r.elements.length ? <Vide>Aucun signalement ici.</Vide> : <ul className="visites">{r.elements.map(s => <li key={s._id}>
      <div><strong>{TYPES[s.type]}</strong> · <button className="lien-texte souligne" onClick={() => ouvrirLieu(s.lieuId)}>{s.lieu} ({s.ville})</button><small>{s.auteur ?? "Compte supprimé"} · {afficherDate(s.date)}</small>{s.message && <p>{s.message}</p>}</div>
      <span className={s.statut === "nouveau" ? "puce alerte-puce" : "puce neutre"}>{STATUTS[s.statut]}</span>
      {s.statut === "nouveau" && <div className="actions-ligne"><button className="discret" onClick={() => agir(`/signalements/${s._id}`, { statut: "traite" }, "Signalement traité. Son auteur est prévenu.")}><Check size={15} aria-hidden="true" />Traité</button><button className="discret" onClick={() => agir(`/signalements/${s._id}`, { statut: "rejete" }, "Signalement classé sans suite.")}><X size={15} aria-hidden="true" />Sans suite</button></div>}
    </li>)}</ul>}{r && <Pages {...r} onPage={setPage} />}</div>;
}

function Avis({ ouvrirLieu }) {
  const [page, setPage] = useState(1);
  const [donnees, recharger] = useDonnees(`/avis?page=${page}&limite=12`);
  const agir = useAction(recharger);
  const r = donnees?.[0];
  return <div className="panneau tableau">{!r ? <Chargement /> : !r.elements.length ? <Vide>Aucun commentaire publié.</Vide> : <ul className="visites">{r.elements.map(a => <li key={a.id}>
    <div><button className="lien-texte" onClick={() => ouvrirLieu(a.lieuId)}><strong>{a.lieu}</strong></button><small>{a.auteur} · {afficherDate(a.date)}</small><p>{a.commentaire}</p></div>
    {a.note && <Etoiles note={a.note} />}{a.masque && <span className="puce alerte-puce">Masqué</span>}
    <div className="actions-ligne"><button className="discret" onClick={() => agir(`/avis/${a.id}`, { masque: !a.masque }, a.masque ? "Commentaire de nouveau visible." : "Commentaire masqué. Son auteur est prévenu.")}>{a.masque ? <Eye size={15} aria-hidden="true" /> : <EyeOff size={15} aria-hidden="true" />}{a.masque ? "Afficher" : "Masquer"}</button></div>
  </li>)}</ul>}{r && <Pages {...r} onPage={setPage} />}</div>;
}

export default function Moderation({ ouvrirLieu }) {
  const [onglet, setOnglet] = useState("signalements");
  return <><Entete titre="Signalements et avis" texte="Corrigez les fiches signalées et masquez les commentaires inadaptés." />
    <div className="onglets" role="tablist"><button role="tab" aria-selected={onglet === "signalements"} onClick={() => setOnglet("signalements")}><Flag size={16} aria-hidden="true" />Signalements</button><button role="tab" aria-selected={onglet === "avis"} onClick={() => setOnglet("avis")}><MessageSquareText size={16} aria-hidden="true" />Commentaires</button></div>
    {onglet === "signalements" ? <Signalements ouvrirLieu={ouvrirLieu} /> : <Avis ouvrirLieu={ouvrirLieu} />}</>;
}
