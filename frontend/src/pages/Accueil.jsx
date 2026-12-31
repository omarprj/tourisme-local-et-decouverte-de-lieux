import { useState } from "react";
import { CalendarCheck, Heart, LocateFixed, SlidersHorizontal, Sparkles, Star } from "lucide-react";
import CarteLieu from "../CarteLieu.jsx";
import { session } from "../api.js";
import { Chargement, Entete, Source, Vide, useDonnees } from "../ui.jsx";
import { usePosition } from "../position.js";

const SIGNAUX = { categorie: "Vos goûts", communaute: "Visiteurs similaires", proximite: "Proximité", qualite: "Notes", preferences: "Vos préférences" };
const ICONES = { categorie: Heart, communaute: Sparkles, proximite: LocateFixed, qualite: Star, preferences: SlidersHorizontal, decouverte: Sparkles };

function Recommandations({ ouvrirLieu, villes }) {
  const [ville, setVille] = useState("");
  const { position, localiser, oublier, enCours } = usePosition();
  const q = new URLSearchParams({ limite: 12, ...(ville && { ville }), ...position });
  const [donnees] = useDonnees(`/moi/recommandations?${q}`);
  const r = donnees?.[0];
  return <>
    <div className="panneau outils">
      <select aria-label="Ville" value={ville} onChange={e => setVille(e.target.value)}><option value="">Tout le Maroc</option>{villes.map(v => <option key={v}>{v}</option>)}</select>
      <button className="secondaire" aria-pressed={Boolean(position)} disabled={enCours} onClick={position ? oublier : localiser}><LocateFixed size={16} aria-hidden="true" />{enCours ? "Localisation…" : position ? "Oublier ma position" : "Près de moi"}</button>
      <a className="bouton secondaire" href="#profil"><SlidersHorizontal size={16} aria-hidden="true" />Mes préférences</a>
    </div>
    {!r ? <Chargement /> : <>
      {!r.neo4jDisponible && <p className="alerte">Le graphe est momentanément indisponible : ces propositions reposent seulement sur vos préférences et les notes.</p>}
      {!r.profil.visites && !r.profil.favoris && <p className="alerte bonne">Vous débutez : {r.profil.preferences ? "ces idées suivent vos préférences" : <>indiquez vos <a href="#profil">préférences</a>, ajoutez des favoris</>} ou notez un lieu visité pour les affiner.</p>}
      {r.recommandations.length ? <div className="grille-lieux">{r.recommandations.map(l => <CarteLieu key={l._id} lieu={l} ouvrirLieu={ouvrirLieu}>
        <span className="raisons">{l.raisons.slice(0, 3).map(x => { const Icone = ICONES[x.type]; return <span key={x.texte}><Icone size={13} aria-hidden="true" />{x.texte}</span>; })}</span>
      </CarteLieu>)}</div> : <div className="panneau"><Vide>Aucun lieu nouveau avec ces filtres.</Vide></div>}
      <details className="panneau explication"><summary>Comment ces lieux sont-ils choisis ?</summary>
        <p>Chaque lieu que vous n’avez pas visité reçoit un score. C’est un calcul simple et fixe, sans apprentissage automatique :</p>
        <ul>{Object.entries(r.poids).map(([cle, poids]) => <li key={cle}><b>{Math.round(poids * 100)} %</b> {SIGNAUX[cle]} {["communaute", "proximite"].includes(cle) && <Source base="Neo4j" />}</li>)}</ul>
        <p>Les catégories sont ensuite alternées pour varier les idées.</p></details>
    </>}
  </>;
}

export default function Accueil({ ouvrirLieu }) {
  const [donnees] = useDonnees("/moi", "/lieux");
  if (!donnees) return <Chargement />;
  const [moi, lieux] = donnees;
  const villes = [...new Set(lieux.map(l => l.ville))].sort((a, b) => a.localeCompare(b));
  return <>
    <Entete titre={`Bonjour ${session.compte().nom.split(" ")[0]}`} texte="Des lieux que vous n’avez pas encore visités, choisis selon vos goûts."><a className="bouton secondaire" href="#mes-visites"><CalendarCheck size={16} aria-hidden="true" />Mes visites</a></Entete>
    {moi.visiteurId ? <Recommandations ouvrirLieu={ouvrirLieu} villes={villes} />
      : <p className="alerte">Un profil de visiteur existe déjà avec votre adresse. Confirmez votre e-mail depuis <a href="#profil">votre profil</a> pour le retrouver.</p>}
  </>;
}
