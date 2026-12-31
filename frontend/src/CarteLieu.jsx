import { MapPin, Navigation, Star } from "lucide-react";
import { afficherDistance, afficherNote } from "./api.js";
import { Couverture, PuceCategorie } from "./categories.jsx";
import { BoutonFavori } from "./favoris.jsx";

export const NoteLieu = ({ moyenne, visites }) => visites
  ? <span className="note" title={`${visites} visite(s)`}><Star size={14} fill="currentColor" aria-hidden="true" /><b>{afficherNote(moyenne)}</b><small>({visites.toLocaleString("fr-FR")})</small></span>
  : <small>Pas encore noté</small>;

export default function CarteLieu({ lieu, ouvrirLieu, children }) {
  const id = lieu._id ?? lieu.id;
  return <article className="carte-lieu">
    <BoutonFavori id={id} nom={lieu.nom} />
    <button type="button" className="ouvrir" onClick={() => ouvrirLieu(id)}>
      <Couverture categorie={lieu.categorie} photo={lieu.photos?.[0]} />
      <span className="carte-corps"><strong>{lieu.nom}</strong>
        <span className="ligne-meta"><small><MapPin size={13} aria-hidden="true" />{lieu.ville}</small><NoteLieu {...lieu} />{lieu.distance != null && <small><Navigation size={12} aria-hidden="true" />{afficherDistance(lieu.distance)}</small>}</span>
        <PuceCategorie nom={lieu.categorie} />{children ?? <span className="extrait">{lieu.description}</span>}</span>
    </button>
  </article>;
}
