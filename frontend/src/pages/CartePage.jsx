import { useMemo, useState } from "react";
import { X } from "lucide-react";
import Carte from "../Carte.jsx";
import { apparence } from "../categories.jsx";
import { Chargement, Entete, useDonnees } from "../ui.jsx";

const AUCUN = [];

export default function CartePage({ id, ouvrirLieu }) {
  const [donnees] = useDonnees("/lieux", "/categories", "/proximites");
  const [choisies, setChoisies] = useState([]);
  const [ville, setVille] = useState("");
  const [afficherLiens, setAfficherLiens] = useState(true);
  const { situes, villes, categories, proximites } = useMemo(() => {
    if (!donnees) return {};
    const [lieux, categories, proximites] = donnees;
    const noms = new Map(categories.map(c => [c._id, c.nom]));
    const situes = lieux.filter(l => l.latitude != null).map(l => ({ ...l, categorie: noms.get(l.categorieId) }));
    return { situes, categories: categories.filter(c => situes.some(l => l.categorieId === c._id)), proximites, villes: [...new Set(situes.map(l => l.ville))].sort((a, b) => a.localeCompare(b)) };
  }, [donnees]);
  const cible = situes?.find(l => l._id === id);
  const visibles = useMemo(() => (situes ?? AUCUN)
    .filter(l => (!ville || l.ville === ville) && (!choisies.length || choisies.includes(l.categorie)))
    .map(l => l._id === id ? { ...l, etat: "choisi" } : l), [situes, ville, choisies, id]);
  const liens = useMemo(() => {
    if (!afficherLiens || !proximites) return AUCUN;
    const parId = new Map(visibles.map(l => [l._id, l]));
    return proximites.map(p => [parId.get(p.lieuAId), parId.get(p.lieuBId)]).filter(([a, b]) => a && b);
  }, [visibles, proximites, afficherLiens]);
  if (!donnees) return <Chargement />;
  const basculer = nom => setChoisies(choisies.includes(nom) ? choisies.filter(x => x !== nom) : [...choisies, nom]);
  return <>
    <Entete titre="Carte" texte={`${visibles.length} lieux. Cliquez sur une ville pour voir ses lieux.`}>
      <label className="case"><input type="checkbox" checked={afficherLiens} onChange={e => setAfficherLiens(e.target.checked)} />Liens de proximité</label>
      <select aria-label="Ville" value={ville} onChange={e => setVille(e.target.value)}><option value="">Tout le Maroc</option>{villes.map(v => <option key={v}>{v}</option>)}</select>
    </Entete>
    <div className="filtres-categories" role="group" aria-label="Catégories">
      {categories.map(({ nom }) => { const { Icone, couleur } = apparence(nom); return <button key={nom} type="button" className="puce categorie" aria-pressed={choisies.includes(nom)} style={{ "--teinte": couleur }} onClick={() => basculer(nom)}><Icone size={14} aria-hidden="true" />{nom}</button>; })}
      {choisies.length > 0 && <button type="button" className="discret" onClick={() => setChoisies([])}><X size={14} aria-hidden="true" />Tout afficher</button>}
    </div>
    <Carte lieux={visibles} liens={liens} cadrage={ville || "maroc"} centre={cible} onChoisir={l => ouvrirLieu(l._id)} hauteur="calc(100vh - 270px)" />
  </>;
}
