import { useState } from "react";
import { Plus } from "lucide-react";
import { api } from "../api.js";
import { Actions, Chargement, Confirmation, Entete, Formulaire, Tableau, useDonnees, useNotifier } from "../ui.jsx";

const RAD = Math.PI / 180;
function distance(a, b) {
  if (a?.latitude == null || b?.latitude == null) return "—";
  const h = Math.sin((b.latitude - a.latitude) * RAD / 2) ** 2 + Math.cos(a.latitude * RAD) * Math.cos(b.latitude * RAD) * Math.sin((b.longitude - a.longitude) * RAD / 2) ** 2;
  const km = 12742 * Math.asin(Math.sqrt(h));
  if (km < 0.05) return "moins de 50 m";
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} km`;
}

export default function Proximites({ ouvrirLieu }) {
  const notifier = useNotifier();
  const [donnees, recharger] = useDonnees("/proximites", "/lieux");
  const [ajout, setAjout] = useState(false);
  const [ville, setVille] = useState("");
  const [suppression, setSuppression] = useState(null);
  if (!donnees) return <Chargement />;
  const [proximites, lieux] = donnees;
  const lieu = new Map(lieux.map(l => [l._id, l]));
  const villes = [...new Set(lieux.map(l => l.ville))].sort();
  const lignes = proximites.filter(p => !ville || lieu.get(p.lieuAId)?.ville === ville);
  const options = lieux.filter(l => !ville || l.ville === ville).map(l => [l._id, `${l.nom} — ${l.ville}`]);
  return <>
    <Entete titre="Proximités" texte="Liens entre lieux proches d'une même ville, valables dans les deux sens."><button onClick={() => setAjout(true)}><Plus size={17} aria-hidden="true" />Nouvelle proximité</button></Entete>
    <Tableau lignes={lignes} vide="Aucune proximité."
      filtres={<select aria-label="Ville" value={ville} onChange={e => setVille(e.target.value)}><option value="">Toutes les villes</option>{villes.map(v => <option key={v}>{v}</option>)}</select>}
      colonnes={[
        ["Lieu A", p => <button className="lien-texte" onClick={() => ouvrirLieu(p.lieuAId)}>{lieu.get(p.lieuAId)?.nom}</button>, p => lieu.get(p.lieuAId)?.nom],
        ["Lieu B", p => <button className="lien-texte" onClick={() => ouvrirLieu(p.lieuBId)}>{lieu.get(p.lieuBId)?.nom}</button>, p => lieu.get(p.lieuBId)?.nom],
        ["Ville", p => lieu.get(p.lieuAId)?.ville],
        ["À vol d'oiseau", p => distance(lieu.get(p.lieuAId), lieu.get(p.lieuBId))],
        ["Actions", p => <Actions libelle="Retirer" onSupprimer={() => setSuppression(p)} />]
      ]} />
    {ajout && <Formulaire titre="Nouvelle proximité" champs={[{ nom: "lieuAId", libelle: "Premier lieu", options }, { nom: "lieuBId", libelle: "Deuxième lieu (même ville)", options }]}
      onFermer={() => setAjout(false)} onValider={async valeurs => { await api("/proximites", { method: "POST", body: valeurs }); notifier("Proximité ajoutée."); recharger(); }} />}
    {suppression && <Confirmation message={`Retirer le lien entre ${lieu.get(suppression.lieuAId)?.nom} et ${lieu.get(suppression.lieuBId)?.nom} ?`} onFermer={() => setSuppression(null)} onConfirmer={async () => { await api(`/proximites/${suppression._id}`, { method: "DELETE" }); notifier("Proximité retirée."); recharger(); }} />}
  </>;
}
