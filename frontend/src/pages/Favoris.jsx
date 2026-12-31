import CarteLieu from "../CarteLieu.jsx";
import { useFavoris } from "../favoris.jsx";
import { Chargement, Entete, Vide, useDonnees } from "../ui.jsx";

export default function Favoris({ ouvrirLieu }) {
  const { ids, actif } = useFavoris();
  if (!actif) return <><Entete titre="Mes favoris" texte="" /><p className="alerte">Confirmez votre e-mail depuis <a href="#profil">votre profil</a> pour utiliser les favoris.</p></>;
  return <Liste ids={ids} ouvrirLieu={ouvrirLieu} />;
}

function Liste({ ids, ouvrirLieu }) {
  // Rechargé quand un favori est ajouté depuis une fiche ouverte par-dessus la page.
  const [donnees] = useDonnees(`/moi/favoris?n=${ids.size}`);
  if (!donnees) return <Chargement />;
  const lieux = donnees[0].filter(l => ids.has(l._id));
  return <>
    <Entete titre="Mes favoris" texte={`${lieux.length} lieu${lieux.length > 1 ? "x" : ""} gardé${lieux.length > 1 ? "s" : ""} pour plus tard.`} />
    {lieux.length ? <div className="grille-lieux">{lieux.map(l => <CarteLieu key={l._id} lieu={l} ouvrirLieu={ouvrirLieu} />)}</div>
      : <div className="panneau"><Vide>Touchez le cœur d’un lieu pour le retrouver ici.</Vide><a className="bouton" href="#explorer">Explorer les lieux</a></div>}
  </>;
}
