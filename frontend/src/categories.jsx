import { BedDouble, Coffee, Landmark, Library, MapPin, Mountain, ShoppingBag, Sparkles, Trees, UtensilsCrossed, Waves } from "lucide-react";

// Icône et teinte de chaque catégorie. Une catégorie ajoutée par l'utilisateur reçoit l'apparence par défaut.
const APPARENCE = {
  "Musées": [Library, "#7a4fa3"], "Culture": [Library, "#7a4fa3"],
  "Histoire": [Landmark, "#a8542f"],
  "Nature": [Trees, "#2f7d4f"],
  "Panoramas": [Mountain, "#4a6b8a"],
  "Plages": [Waves, "#1f7fa8"],
  "Gastronomie": [UtensilsCrossed, "#b8453a"],
  "Cafés": [Coffee, "#7d5a3c"],
  "Souks et artisanat": [ShoppingBag, "#b07414"],
  "Hébergement": [BedDouble, "#3f5fa8"],
  "Incontournables": [Sparkles, "#a83e6e"]
};

export const apparence = nom => {
  const [Icone, couleur] = APPARENCE[nom] ?? [MapPin, "#1d5c45"];
  return { Icone, couleur };
};

export function PuceCategorie({ nom }) {
  const { Icone, couleur } = apparence(nom);
  return <span className="puce categorie" style={{ "--teinte": couleur }}><Icone size={13} aria-hidden="true" />{nom ?? "—"}</span>;
}

// Photo du lieu si elle existe, chargée quand elle approche de l'écran. Sinon, motif de zellige à la couleur de la catégorie.
export function Couverture({ categorie, children, haute, photo }) {
  const { Icone, couleur } = apparence(categorie);
  return <div className={haute ? "couverture haute" : "couverture"} style={{ "--teinte": couleur }}>
    {photo && <img src={photo.url} alt="" loading="lazy" decoding="async" onError={e => e.currentTarget.remove()} />}
    <span className="medaillon"><Icone size={haute ? 30 : 22} aria-hidden="true" /></span>{children}
  </div>;
}
