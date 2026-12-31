import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { api, estAdmin } from "./api.js";
import { apparence } from "./categories.jsx";
import { Avatar } from "./ui.jsx";

const simple = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Recherche globale (Ctrl+K) dans les pages, les lieux et les visiteurs.
export default function Recherche({ pages, onFermer, onLieu }) {
  const ref = useRef(null);
  const [texte, setTexte] = useState("");
  const [index, setIndex] = useState(0);
  const [base, setBase] = useState([[], [], []]);
  useEffect(() => {
    ref.current.showModal();
    Promise.all([api("/lieux"), estAdmin() ? api("/visiteurs") : [], api("/categories")]).then(setBase).catch(() => {});
  }, []);
  const [lieux, visiteurs, categories] = base;
  const q = simple(texte.trim());
  const nomCategorie = id => categories.find(c => c._id === id)?.nom;
  const aller = hash => () => { window.location.hash = hash; };
  const resultats = [
    ...pages.filter(([, l]) => simple(l).includes(q)).map(([cle, libelle, Icone]) => ({ cle, titre: libelle, detail: "Page", visuel: <span className="pastille"><Icone size={16} /></span>, agir: aller(cle) })),
    ...(q ? lieux.filter(l => simple(`${l.nom} ${l.ville}`).includes(q)).slice(0, 7).map(l => {
      const { Icone, couleur } = apparence(nomCategorie(l.categorieId));
      return { cle: l._id, titre: l.nom, detail: `Lieu · ${l.ville}`, visuel: <span className="pastille" style={{ "--teinte": couleur }}><Icone size={16} /></span>, agir: () => onLieu(l._id) };
    }) : []),
    ...(q ? visiteurs.filter(v => simple(`${v.nom} ${v.email}`).includes(q)).slice(0, 5).map(v => ({ cle: v._id, titre: v.nom, detail: `Visiteur · ${v.email}`, visuel: <Avatar nom={v.nom} />, agir: aller(`visiteurs/${v._id}`) })) : [])
  ];
  const choisir = r => { onFermer(); r?.agir(); };
  function clavier(e) {
    const sens = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (sens && resultats.length) { e.preventDefault(); setIndex((index + sens + resultats.length) % resultats.length); }
    if (e.key === "Enter") { e.preventDefault(); choisir(resultats[index]); }
  }
  return <dialog ref={ref} className="recherche-globale" aria-label="Recherche" onCancel={e => { e.preventDefault(); onFermer(); }} onClick={e => e.target === ref.current && onFermer()}>
    <div className="champ"><Search size={18} aria-hidden="true" /><input autoFocus placeholder={estAdmin() ? "Un lieu, une ville, un visiteur…" : "Un lieu, une ville, une page…"} aria-label="Rechercher partout" value={texte} onChange={e => { setTexte(e.target.value); setIndex(0); }} onKeyDown={clavier} /><kbd>Échap</kbd></div>
    <ul>{resultats.map((r, i) => <li key={r.cle}><button type="button" className={i === index ? "actif" : ""} onMouseEnter={() => setIndex(i)} onClick={() => choisir(r)}>{r.visuel}<span><strong>{r.titre}</strong><small>{r.detail}</small></span></button></li>)}
      {!resultats.length && <li className="vide">Aucun résultat pour « {texte} ».</li>}</ul>
  </dialog>;
}
