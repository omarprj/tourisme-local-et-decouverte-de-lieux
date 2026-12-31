import { useState } from "react";
import { LayoutGrid, List, MapPin, Plus, Search } from "lucide-react";
import { api } from "../api.js";
import { Couverture, PuceCategorie } from "../categories.jsx";
import { Actions, Chargement, Confirmation, Entete, Formulaire, Tableau, Vide, useDonnees, useNotifier } from "../ui.jsx";

const simple = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function Catalogue({ ouvrirLieu }) {
  const [vue, setVue] = useState("cartes");
  const [texte, setTexte] = useState("");
  const [limite, setLimite] = useState(24);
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
    { nom: "latitude", libelle: "Latitude (facultative, ex. 31.62586)", type: "number", step: "any", min: -90, max: 90, facultatif: true },
    { nom: "longitude", libelle: "Longitude (facultative, ex. -7.98916)", type: "number", step: "any", min: -180, max: 180, facultatif: true },
    { nom: "adresse", libelle: "Adresse (facultative)", facultatif: true, maxLength: 200 },
    { nom: "horaires", libelle: "Horaires (facultatifs)", facultatif: true, maxLength: 300 },
    { nom: "telephone", libelle: "Téléphone (facultatif)", facultatif: true, maxLength: 60 },
    { nom: "siteWeb", libelle: "Site web (facultatif)", type: "url", facultatif: true, placeholder: "https://" },
    { nom: "infosPratiques", libelle: "À savoir : tarif, accès… (facultatif)", type: "textarea", facultatif: true, maxLength: 500 },
    { nom: "photoUrl", libelle: "Adresse d’une photo libre de droits (facultative)", facultatif: true, placeholder: "https://…" },
    { nom: "photoAuteur", libelle: "Auteur de la photo", facultatif: true, maxLength: 120 },
    { nom: "photoLicence", libelle: "Licence de la photo (ex. CC BY-SA 4.0)", facultatif: true, maxLength: 120 }
  ] : [{ nom: "nom", libelle: "Nom", maxLength: 60 }];
  const villes = [...new Set(lieux.map(l => l.ville))].sort();

  const editer = l => setEdition(enLieux ? { ...l, photoUrl: l.photos?.[0]?.url, photoAuteur: l.photos?.[0]?.auteur, photoLicence: l.photos?.[0]?.licence } : l);
  async function enregistrer({ photoUrl, photoAuteur, photoLicence, ...valeurs }) {
    if (enLieux) {
      const [premiere, ...suivantes] = edition.photos ?? [];
      const page = photoUrl === premiere?.url ? premiere?.page : "";
      valeurs.photos = [...(photoUrl ? [{ url: photoUrl, auteur: photoAuteur, licence: photoLicence, page }] : []), ...suivantes];
    }
    await api(edition._id ? `/${onglet}/${edition._id}` : `/${onglet}`, { method: edition._id ? "PATCH" : "POST", body: valeurs });
    notifier("Enregistrement effectué.");
    recharger();
  }
  const actions = ["Actions", x => <Actions onModifier={() => editer(x)} onSupprimer={() => setSuppression(x)} />];

  const filtres = lieux.filter(l => (!ville || l.ville === ville) && (!categorieId || l.categorieId === categorieId));
  const selecteurs = <>
    <select aria-label="Ville" value={ville} onChange={e => setVille(e.target.value)}><option value="">Toutes les villes</option>{villes.map(v => <option key={v}>{v}</option>)}</select>
    <select aria-label="Catégorie" value={categorieId} onChange={e => setCategorieId(e.target.value)}><option value="">Toutes les catégories</option>{categories.map(c => <option key={c._id} value={c._id}>{c.nom}</option>)}</select>
  </>;
  const cartes = filtres.filter(l => simple(`${l.nom} ${l.ville}`).includes(simple(texte)));

  return <>
    <Entete titre="Lieux et catégories" texte="Le catalogue touristique commun."><button onClick={() => setEdition({})}><Plus size={17} aria-hidden="true" />{enLieux ? "Nouveau lieu" : "Nouvelle catégorie"}</button></Entete>
    <div className="onglets" role="tablist">
      <button role="tab" aria-selected={enLieux} onClick={() => setOnglet("lieux")}>Lieux ({lieux.length})</button>
      <button role="tab" aria-selected={!enLieux} onClick={() => setOnglet("categories")}>Catégories ({categories.length})</button>
      {enLieux && <span className="vues"><button aria-label="Vue en cartes" aria-pressed={vue === "cartes"} onClick={() => setVue("cartes")}><LayoutGrid size={17} /></button><button aria-label="Vue en tableau" aria-pressed={vue === "tableau"} onClick={() => setVue("tableau")}><List size={17} /></button></span>}
    </div>
    {enLieux && vue === "cartes" ? <>
      <div className="panneau outils"><span className="recherche"><Search size={16} aria-hidden="true" /><input type="search" placeholder="Rechercher un lieu ou une ville…" aria-label="Rechercher" value={texte} onChange={e => { setTexte(e.target.value); setLimite(24); }} /></span>{selecteurs}</div>
      {cartes.length ? <div className="grille-lieux">{cartes.slice(0, limite).map(l => <article className="carte-lieu" key={l._id}>
        <button type="button" className="ouvrir" onClick={() => ouvrirLieu(l._id)}><Couverture categorie={nomCategorie(l.categorieId)} photo={l.photos?.[0]} /><span className="carte-corps"><strong>{l.nom}</strong><small><MapPin size={13} aria-hidden="true" />{l.ville}</small><PuceCategorie nom={nomCategorie(l.categorieId)} /><span className="extrait">{l.description}</span></span></button>
        <Actions onModifier={() => editer(l)} onSupprimer={() => setSuppression(l)} />
      </article>)}</div> : <div className="panneau"><Vide>Aucun lieu ne correspond.</Vide></div>}
      {cartes.length > limite && <p className="centre"><button className="secondaire" onClick={() => setLimite(limite + 24)}>Afficher plus ({cartes.length - limite} restants)</button></p>}
    </> : enLieux ? <Tableau key="lieux" vide="Aucun lieu ne correspond." onLigne={l => ouvrirLieu(l._id)}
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
