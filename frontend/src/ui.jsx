import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Database, Inbox, Pencil, Search, Star, Trash2, X } from "lucide-react";
import { api, estAdmin } from "./api.js";

const Notifier = createContext(() => {});
export const useNotifier = () => useContext(Notifier);

export function Notifications({ children }) {
  const [liste, setListe] = useState([]);
  const notifier = useCallback((texte, type = "ok") => {
    const id = Math.random();
    setListe(actuelle => [...actuelle, { id, texte, type }]);
    setTimeout(() => setListe(actuelle => actuelle.filter(x => x.id !== id)), 4500);
  }, []);
  return <Notifier.Provider value={notifier}>
    {children}
    <div className="toasts" role="status" aria-live="polite">
      {liste.map(x => <div key={x.id} className={`toast ${x.type}`}>{x.texte}</div>)}
    </div>
  </Notifier.Provider>;
}

// Charge des ressources de l'API et les recharge à la demande.
export function useDonnees(...urls) {
  const notifier = useNotifier();
  const [donnees, setDonnees] = useState(null);
  const demande = useRef(0);
  const recharger = useCallback(() => {
    // Seule la dernière demande compte : une réponse lente ne remplace pas une plus récente.
    const numero = ++demande.current;
    return Promise.all(urls.map(url => api(url))).then(r => { if (numero === demande.current) setDonnees(r); }).catch(e => notifier(e.message, "erreur"));
  }, [urls.join("|")]);
  useEffect(() => { recharger(); }, [recharger]);
  return [donnees, recharger];
}

export function Entete({ titre, texte, children }) {
  return <header className="entete"><div><h1>{titre}</h1><p>{texte}</p></div><div className="actions">{children}</div></header>;
}

export const Vide = ({ children }) => <p className="vide"><Inbox size={18} aria-hidden="true" />{children}</p>;
export const Chargement = () => <div className="squelette" role="status" aria-label="Chargement"><i /><i /><i /></div>;
export const Source = ({ base }) => <span className={`source ${base.toLowerCase()}`}><Database size={11} aria-hidden="true" />{base}</span>;

const TEINTES = ["#1d5c45", "#8a4b2a", "#3f5fa8", "#7a4fa3", "#8a6414", "#1f6f8f"];
export function Avatar({ nom, grand }) {
  const initiales = nom.split(/\s+/).map(m => m[0]).slice(0, 2).join("").toUpperCase();
  const teinte = TEINTES[[...nom].reduce((s, c) => s + c.charCodeAt(0), 0) % TEINTES.length];
  return <span className={grand ? "avatar grand" : "avatar"} style={{ background: teinte }} aria-hidden="true">{initiales}</span>;
}

// Volet latéral pour consulter une fiche sans quitter la page.
export function Panneau({ titre, entete, onFermer, children }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  return <dialog ref={ref} className="volet" aria-label={titre} onCancel={e => { e.preventDefault(); onFermer(); }} onClick={e => e.target === ref.current && onFermer()}>
    <div className="volet-contenu">{entete}<button type="button" className="fermer" onClick={onFermer} aria-label="Fermer"><X size={20} /></button>
      <div className="volet-corps"><h2>{titre}</h2>{children}</div></div>
  </dialog>;
}
export const Etoiles = ({ note }) => <span className="etoiles" role="img" aria-label={`${note} sur 5`}>{[1, 2, 3, 4, 5].map(n => <Star key={n} size={14} className={n <= Math.round(note) ? "pleine" : ""} fill="currentColor" aria-hidden="true" />)}</span>;

export function Modal({ titre, onFermer, children, large }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  return <dialog ref={ref} className={large ? "modal large" : "modal"} onCancel={e => { e.preventDefault(); onFermer(); }}>
    <header><h2>{titre}</h2><button type="button" className="fermer" onClick={onFermer} aria-label="Fermer"><X size={20} /></button></header>
    {children}
  </dialog>;
}

export function Formulaire({ titre, champs, initial = {}, onValider, onFermer, bouton = "Enregistrer", texte }) {
  const notifier = useNotifier();
  const [valeurs, setValeurs] = useState(() => Object.fromEntries(champs.map(c => [c.nom, initial[c.nom] ?? c.defaut ?? ""])));
  const [envoi, setEnvoi] = useState(false);
  async function soumettre(event) {
    event.preventDefault();
    setEnvoi(true);
    try { await onValider(valeurs); onFermer(); }
    catch (erreur) { notifier(erreur.message, "erreur"); setEnvoi(false); }
  }
  return <Modal titre={titre} onFermer={onFermer}>
    <form onSubmit={soumettre}>
      {texte && <p className="aide">{texte}</p>}
      {champs.map(({ nom, libelle, type = "text", options, facultatif, ...reste }) => {
        const commun = { value: valeurs[nom], required: !facultatif, onChange: e => setValeurs({ ...valeurs, [nom]: e.target.value }), ...reste };
        return <label key={nom}>{libelle}
          {options ? <select {...commun}><option value="">Choisir…</option>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
            : type === "textarea" ? <textarea {...commun} /> : <input type={type} {...commun} />}
        </label>;
      })}
      <footer><button type="button" className="secondaire" onClick={onFermer}>Annuler</button><button disabled={envoi}>{envoi ? "Un instant…" : bouton}</button></footer>
    </form>
  </Modal>;
}

export function Confirmation({ message, onConfirmer, onFermer, titre = "Confirmer la suppression", bouton = "Supprimer" }) {
  const notifier = useNotifier();
  async function confirmer() {
    try { await onConfirmer(); }
    catch (erreur) { notifier(erreur.message, "erreur"); }
    onFermer();
  }
  return <Modal titre={titre} onFermer={onFermer}>
    <p>{message}</p>
    <footer><button className="secondaire" onClick={onFermer}>Annuler</button><button className="danger" onClick={confirmer}>{bouton}</button></footer>
  </Modal>;
}

// Pagination d'une liste découpée par le serveur.
export function Pages({ page, pages, total, onPage }) {
  return <div className="pagination"><span>{total.toLocaleString("fr-FR")} résultat(s)</span>
    {pages > 1 && <div><button className="secondaire" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft size={16} aria-hidden="true" />Précédent</button><span>{page} / {pages}</span><button className="secondaire" disabled={page >= pages} onClick={() => onPage(page + 1)}>Suivant<ChevronRight size={16} aria-hidden="true" /></button></div>}</div>;
}

// Valeur stable : attend une courte pause dans la saisie avant d'interroger le serveur.
export function useDiffere(valeur, delai = 300) {
  const [stable, setStable] = useState(valeur);
  useEffect(() => { const m = setTimeout(() => setStable(valeur), delai); return () => clearTimeout(m); }, [valeur, delai]);
  return stable;
}

// Tableau avec recherche et pagination. colonnes : [titre, rendu, texte recherché]
export function Tableau({ colonnes, lignes, vide, recherche = true, filtres, onLigne }) {
  const [texte, setTexte] = useState("");
  const [page, setPage] = useState(0);
  const filtrees = lignes.filter(ligne => !texte || colonnes.some(([, , brut]) => brut?.(ligne)?.toLowerCase().includes(texte.toLowerCase())));
  const pages = Math.max(1, Math.ceil(filtrees.length / 12));
  const courante = Math.min(page, pages - 1);
  return <div className="panneau tableau">
    {(recherche || filtres) && <div className="outils">
      {recherche && <span className="recherche"><Search size={16} aria-hidden="true" /><input type="search" placeholder="Rechercher…" aria-label="Rechercher" value={texte} onChange={e => { setTexte(e.target.value); setPage(0); }} /></span>}
      {filtres}
    </div>}
    {!filtrees.length ? <Vide>{vide}</Vide> : <div className="defilement"><table>
      <thead><tr>{colonnes.map(([titre]) => <th key={titre}>{titre}</th>)}</tr></thead>
      <tbody>{filtrees.slice(courante * 12, courante * 12 + 12).map(ligne => <tr key={ligne._id} className={onLigne ? "cliquable" : ""} onClick={onLigne && (e => !e.target.closest("button, a") && onLigne(ligne))}>{colonnes.map(([titre, rendu]) => <td key={titre} data-titre={titre}>{rendu(ligne)}</td>)}</tr>)}</tbody>
    </table></div>}
    <div className="pagination">
      <span>{filtrees.length.toLocaleString("fr-FR")} résultat(s)</span>
      {pages > 1 && <div><button className="secondaire" disabled={!courante} onClick={() => setPage(courante - 1)}><ChevronLeft size={16} aria-hidden="true" />Précédent</button><span>{courante + 1} / {pages}</span><button className="secondaire" disabled={courante === pages - 1} onClick={() => setPage(courante + 1)}>Suivant<ChevronRight size={16} aria-hidden="true" /></button></div>}
    </div>
  </div>;
}

export const Actions = ({ onModifier, onSupprimer, children, libelle = "Supprimer" }) => <div className="actions-ligne">
  {children}
  {onModifier && <button className="discret" onClick={onModifier}><Pencil size={15} aria-hidden="true" />Modifier</button>}
  {onSupprimer && estAdmin() && <button className="discret rouge" onClick={onSupprimer}><Trash2 size={15} aria-hidden="true" />{libelle}</button>}
</div>;

export function EtatSync() {
  const [etat, setEtat] = useState(null);
  useEffect(() => {
    const lire = () => document.hidden || api("/sync").then(setEtat).catch(() => setEtat(null));
    lire();
    const minuterie = setInterval(lire, 10000);
    return () => clearInterval(minuterie);
  }, []);
  if (!etat) return null;
  const date = etat.derniereReussite ? new Date(etat.derniereReussite).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "jamais";
  return <div className={etat.enAttente ? "sync attente" : "sync"}>
    <strong>{etat.enAttente ? `${etat.enAttente.toLocaleString("fr-FR")} opération(s) en attente` : "Graphe à jour"}</strong>
    <small>Synchronisé : {date}</small>
  </div>;
}
