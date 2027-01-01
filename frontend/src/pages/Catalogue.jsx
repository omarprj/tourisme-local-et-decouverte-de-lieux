import { useState } from "react";
import { Plus } from "lucide-react";
import { api } from "../api.js";
import { PuceCategorie } from "../categories.jsx";
import { Actions, Chargement, Confirmation, Entete, Formulaire, Tableau, useDonnees, useNotifier } from "../ui.jsx";

export default function Catalogue() {
  const notifier = useNotifier();
  const [donnees, recharger] = useDonnees("/lieux", "/categories");
  const [onglet, setOnglet] = useState("lieux");
  const [ville, setVille] = useState("");
  const [categorieId, setCategorieId] = useState("");
  const [edition, setEdition] = useState(null);
  const [suppression, setSuppression] = useState(null);
  if (!donnees) return <Chargement />;
  const [lieux, categories] = donnees;
  const enLieux = onglet === "lieux";
  const singulier = enLieux ? "lieu" : "catégorie";
  const nomCategorie = id => categories.find(c => c._id === id)?.nom ?? "—";
  const champs = enLieux ? [
    { nom: "nom", libelle: "Nom" },
    { nom: "ville", libelle: "Ville", list: "villes" },
    { nom: "categorieId", libelle: "Catégorie", options: categories.map(c => [c._id, c.nom]) },
    { nom: "description", libelle: "Description (facultative)", type: "textarea", facultatif: true, maxLength: 500 },
  ] : [{ nom: "nom", libelle: "Nom", maxLength: 60 }];
  const villes = [...new Set(lieux.map(l => l.ville))].sort();

  async function enregistrer(valeurs) {
    await api(edition._id ? `/${onglet}/${edition._id}` : `/${onglet}`, { method: edition._id ? "PATCH" : "POST", body: valeurs });
    notifier("Enregistrement effectué.");
    recharger();
  }
  const actions = ["Actions", x => <Actions onModifier={() => setEdition(x)} onSupprimer={() => setSuppression(x)} />];

  const filtres = lieux.filter(l => (!ville || l.ville === ville) && (!categorieId || l.categorieId === categorieId));
  const selecteurs = <>
    <select aria-label="Ville" value={ville} onChange={e => setVille(e.target.value)}><option value="">Toutes les villes</option>{villes.map(v => <option key={v}>{v}</option>)}</select>
    <select aria-label="Catégorie" value={categorieId} onChange={e => setCategorieId(e.target.value)}><option value="">Toutes les catégories</option>{categories.map(c => <option key={c._id} value={c._id}>{c.nom}</option>)}</select>
  </>;

  return <>
    <Entete titre="Lieux et catégories" texte="Le catalogue touristique commun."><button onClick={() => setEdition({})}><Plus size={17} aria-hidden="true" />{enLieux ? "Nouveau lieu" : "Nouvelle catégorie"}</button></Entete>
    <div className="onglets" role="tablist">
      <button role="tab" aria-selected={enLieux} onClick={() => setOnglet("lieux")}>Lieux ({lieux.length})</button>
      <button role="tab" aria-selected={!enLieux} onClick={() => setOnglet("categories")}>Catégories ({categories.length})</button>
    </div>
    {enLieux ? <Tableau key="lieux" vide="Aucun lieu ne correspond."
      lignes={filtres}
      filtres={selecteurs}
      colonnes={[
        ["Nom", l => <><strong>{l.nom}</strong><small>{l.description}</small></>, l => l.nom],
        ["Ville", l => l.ville, l => l.ville],
        ["Catégorie", l => <PuceCategorie nom={nomCategorie(l.categorieId)} />],
        actions
      ]} />
      : <Tableau key="categories" vide="Aucune catégorie." lignes={categories} colonnes={[
        ["Nom", c => <PuceCategorie nom={c.nom} />, c => c.nom],
        ["Lieux", c => lieux.filter(l => l.categorieId === c._id).length],
        actions
      ]} />}
    <datalist id="villes">{villes.map(v => <option key={v} value={v} />)}</datalist>
    {edition && <Formulaire titre={edition._id ? `Modifier : ${edition.nom}` : `Ajouter : ${singulier}`} champs={champs} initial={edition} onValider={enregistrer} onFermer={() => setEdition(null)} />}
    {suppression && <Confirmation message={`Supprimer « ${suppression.nom} » ?`} onFermer={() => setSuppression(null)} onConfirmer={async () => { await api(`/${onglet}/${suppression._id}`, { method: "DELETE" }); notifier("Suppression effectuée."); recharger(); }} />}
  </>;
}
