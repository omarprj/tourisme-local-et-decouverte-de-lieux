import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api } from "./api.js";

const TRACES = {
  dashboard: "M4 13h6V4H4zm10 7h6V11h-6zM4 20h6v-3H4zm10-13h6V4h-6z",
  visiteurs: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 10a7 7 0 0 1 14 0M16 4a3.5 3.5 0 0 1 0 7m2 3a6 6 0 0 1 4 6",
  catalogue: "M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  visites: "M5 5h14v16H5zM5 10h14M9 3v4m6-4v4m-6 8 2 2 4-4",
  proximites: "M6 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm12 14a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8 7l8 10",
  supervision: "M3 12h4l3 8 4-16 3 8h4",
  sortie: "M15 4h4v16h-4M10 8l-4 4 4 4m-4-4h10"
};

export function Icone({ nom }) {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={TRACES[nom]} /></svg>;
}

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
  const recharger = useCallback(
    () => Promise.all(urls.map(url => api(url))).then(setDonnees).catch(e => notifier(e.message, "erreur")),
    [urls.join("|")]
  );
  useEffect(() => { recharger(); }, [recharger]);
  return [donnees, recharger];
}

export function Entete({ titre, texte, children }) {
  return <header className="entete"><div><h1>{titre}</h1><p>{texte}</p></div><div className="actions">{children}</div></header>;
}

export const Vide = ({ children }) => <p className="vide">{children}</p>;
export const Chargement = () => <p className="vide">Chargement…</p>;
export const Etoiles = ({ note }) => <span className="etoiles" aria-label={`${note} sur 5`}>{"★".repeat(Math.round(note))}<i>{"★".repeat(5 - Math.round(note))}</i></span>;

export function Modal({ titre, onFermer, children, large }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  return <dialog ref={ref} className={large ? "modal large" : "modal"} onCancel={e => { e.preventDefault(); onFermer(); }}>
    <header><h2>{titre}</h2><button type="button" className="fermer" onClick={onFermer} aria-label="Fermer">×</button></header>
    {children}
  </dialog>;
}

export function Formulaire({ titre, champs, initial = {}, onValider, onFermer }) {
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
      {champs.map(({ nom, libelle, type = "text", options, facultatif, ...reste }) => {
        const commun = { value: valeurs[nom], required: !facultatif, onChange: e => setValeurs({ ...valeurs, [nom]: e.target.value }), ...reste };
        return <label key={nom}>{libelle}
          {options ? <select {...commun}><option value="">Choisir…</option>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
            : type === "textarea" ? <textarea {...commun} /> : <input type={type} {...commun} />}
        </label>;
      })}
      <footer><button type="button" className="secondaire" onClick={onFermer}>Annuler</button><button disabled={envoi}>Enregistrer</button></footer>
    </form>
  </Modal>;
}

export function Confirmation({ message, onConfirmer, onFermer }) {
  const notifier = useNotifier();
  async function confirmer() {
    try { await onConfirmer(); }
    catch (erreur) { notifier(erreur.message, "erreur"); }
    onFermer();
  }
  return <Modal titre="Confirmer la suppression" onFermer={onFermer}>
    <p>{message}</p>
    <footer><button className="secondaire" onClick={onFermer}>Annuler</button><button className="danger" onClick={confirmer}>Supprimer</button></footer>
  </Modal>;
}

// Tableau avec recherche et pagination. colonnes : [titre, rendu, texte recherché]
export function Tableau({ colonnes, lignes, vide, recherche = true, filtres }) {
  const [texte, setTexte] = useState("");
  const [page, setPage] = useState(0);
  const filtrees = lignes.filter(ligne => !texte || colonnes.some(([, , brut]) => brut?.(ligne)?.toLowerCase().includes(texte.toLowerCase())));
  const pages = Math.max(1, Math.ceil(filtrees.length / 12));
  const courante = Math.min(page, pages - 1);
  return <div className="panneau tableau">
    {(recherche || filtres) && <div className="outils">
      {recherche && <input className="recherche" type="search" placeholder="Rechercher…" aria-label="Rechercher" value={texte} onChange={e => { setTexte(e.target.value); setPage(0); }} />}
      {filtres}
    </div>}
    {!filtrees.length ? <Vide>{vide}</Vide> : <div className="defilement"><table>
      <thead><tr>{colonnes.map(([titre]) => <th key={titre}>{titre}</th>)}</tr></thead>
      <tbody>{filtrees.slice(courante * 12, courante * 12 + 12).map(ligne => <tr key={ligne._id}>{colonnes.map(([titre, rendu]) => <td key={titre} data-titre={titre}>{rendu(ligne)}</td>)}</tr>)}</tbody>
    </table></div>}
    <div className="pagination">
      <span>{filtrees.length} résultat(s)</span>
      {pages > 1 && <div><button className="secondaire" disabled={!courante} onClick={() => setPage(courante - 1)}>Précédent</button><span>{courante + 1} / {pages}</span><button className="secondaire" disabled={courante === pages - 1} onClick={() => setPage(courante + 1)}>Suivant</button></div>}
    </div>
  </div>;
}

export const Actions = ({ onModifier, onSupprimer, children, libelle = "Supprimer" }) => <div className="actions-ligne">
  {children}
  {onModifier && <button className="discret" onClick={onModifier}>Modifier</button>}
  {onSupprimer && <button className="discret rouge" onClick={onSupprimer}>{libelle}</button>}
</div>;

export function EtatSync() {
  const [etat, setEtat] = useState(null);
  useEffect(() => {
    const lire = () => api("/sync").then(setEtat).catch(() => setEtat(null));
    lire();
    const minuterie = setInterval(lire, 5000);
    return () => clearInterval(minuterie);
  }, []);
  if (!etat) return null;
  const date = etat.derniereReussite ? new Date(etat.derniereReussite).toLocaleString("fr-FR") : "jamais";
  return <div className={etat.enAttente ? "sync attente" : "sync"}>
    <strong>{etat.enAttente ? `${etat.enAttente} opération(s) en attente` : "Graphe à jour"}</strong>
    <small>Dernière synchronisation : {date}</small>
  </div>;
}
