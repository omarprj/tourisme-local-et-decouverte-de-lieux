import { useEffect, useState } from "react";
import { LocateFixed, Search, X } from "lucide-react";
import CarteLieu from "../CarteLieu.jsx";
import { Chargement, Entete, Pages, Vide, useDiffere, useDonnees } from "../ui.jsx";
import { usePosition } from "../position.js";

const VIDE = { ville: "", categorieId: "", noteMin: "", tri: "pertinence", rayonKm: "", depart: "" };

export default function Explorer({ ouvrirLieu }) {
  const [texte, setTexte] = useState("");
  const [filtres, setFiltres] = useState(VIDE);
  const [page, setPage] = useState(1);
  const { position, localiser, oublier, enCours } = usePosition();
  const recherche = useDiffere(texte);
  const [catalogue] = useDonnees("/lieux", "/categories");
  const depart = catalogue?.[0].find(l => l._id === filtres.depart);
  const origine = position ?? (depart && { latitude: depart.latitude, longitude: depart.longitude });
  const { depart: _, tri, rayonKm, ...autres } = filtres;
  const criteres = Object.fromEntries(Object.entries({ recherche, ...autres, page, limite: 24, ...origine, ...(origine && { rayonKm }), tri: tri === "distance" && !origine ? "" : tri }).filter(([, v]) => v !== ""));
  const [donnees] = useDonnees(`/lieux/recherche?${new URLSearchParams(criteres)}`);
  useEffect(() => { setPage(1); }, [recherche]);
  if (!catalogue) return <Chargement />;
  const [lieux, categories] = catalogue;
  const villes = [...new Set(lieux.map(l => l.ville))].sort((a, b) => a.localeCompare(b));
  const regler = champs => { setFiltres({ ...filtres, ...champs }); setPage(1); };
  const champ = nom => ({ value: filtres[nom], onChange: e => regler({ [nom]: e.target.value }) });
  const actifs = texte || origine || Object.keys(VIDE).some(k => filtres[k] !== VIDE[k]);
  const r = donnees?.[0];
  return <>
    <Entete titre="Explorer" texte="Cherchez parmi les lieux par nom, ville, catégorie, note ou distance." />
    <div className="panneau recherche-avancee">
      <div className="outils"><span className="recherche"><Search size={16} aria-hidden="true" /><input type="search" placeholder="Nom, description, adresse…" aria-label="Rechercher" value={texte} onChange={e => setTexte(e.target.value)} /></span>
        <button className="secondaire" aria-pressed={Boolean(position)} disabled={enCours} onClick={() => position ? oublier() : (regler({ depart: "", tri: "distance" }), localiser())}><LocateFixed size={16} aria-hidden="true" />{enCours ? "Localisation…" : position ? "Oublier ma position" : "Autour de moi"}</button></div>
      <div className="filtres six">
        <label>Ville<select {...champ("ville")}><option value="">Toutes</option>{villes.map(v => <option key={v}>{v}</option>)}</select></label>
        <label>Catégorie<select {...champ("categorieId")}><option value="">Toutes</option>{categories.map(c => <option key={c._id} value={c._id}>{c.nom}</option>)}</select></label>
        <label>Note minimale<select {...champ("noteMin")}><option value="">Toutes</option>{["3", "3.5", "4", "4.5"].map(n => <option key={n} value={n}>{n.replace(".", ",")} et plus</option>)}</select></label>
        <label>À partir de<select value={position ? "" : filtres.depart} disabled={Boolean(position)} onChange={e => regler({ depart: e.target.value, ...(e.target.value ? { tri: "distance" } : { rayonKm: "", tri: "pertinence" }) })}><option value="">{position ? "Ma position" : "Aucun départ"}</option>{lieux.filter(l => l.latitude != null).map(l => <option key={l._id} value={l._id}>{l.ville} — {l.nom}</option>)}</select></label>
        <label>Distance<select {...champ("rayonKm")} disabled={!origine}><option value="">{origine ? "Sans limite" : "Choisir un départ"}</option>{[1, 2, 5, 10, 25, 50, 100].map(k => <option key={k} value={k}>{k} km</option>)}</select></label>
        <label>Trier par<select {...champ("tri")}><option value="pertinence">Pertinence</option><option value="note">Meilleure note</option><option value="popularite">Popularité</option><option value="nom">Nom</option><option value="distance" disabled={!origine}>Distance</option></select></label>
      </div>
      {actifs && <button className="discret" onClick={() => { setTexte(""); setFiltres(VIDE); oublier(); setPage(1); }}><X size={14} aria-hidden="true" />Effacer les filtres</button>}
    </div>
    {!r ? <Chargement /> : r.elements.length ? <><div className="grille-lieux">{r.elements.map(l => <CarteLieu key={l._id} lieu={l} ouvrirLieu={ouvrirLieu} />)}</div>
      <div className="panneau sans-marge"><Pages {...r} onPage={p => { setPage(p); window.scrollTo({ top: 0 }); }} /></div></>
      : <div className="panneau"><Vide>Aucun lieu ne correspond. Retirez un filtre ou augmentez la distance.</Vide></div>}
  </>;
}
