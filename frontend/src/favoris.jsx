import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Heart } from "lucide-react";
import { api, session } from "./api.js";
import { useNotifier } from "./ui.jsx";

const Contexte = createContext(null);
export const useFavoris = () => useContext(Contexte);

// Les favoris sont chargés une fois et partagés par toutes les pages.
export function FournisseurFavoris({ children }) {
  const notifier = useNotifier();
  const [ids, setIds] = useState(() => new Set());
  const actif = Boolean(session.compte()?.visiteurId);
  useEffect(() => { if (actif) api("/moi/favoris?ids=1").then(l => setIds(new Set(l))).catch(() => {}); }, [actif]);
  const basculer = useCallback(async id => {
    const ajout = !ids.has(id);
    const appliquer = present => setIds(avant => { const s = new Set(avant); present ? s.add(id) : s.delete(id); return s; });
    // Affiché tout de suite, annulé si le serveur refuse.
    appliquer(ajout);
    try {
      await api(`/moi/favoris/${id}`, { method: ajout ? "PUT" : "DELETE" });
      notifier(ajout ? "Ajouté à vos favoris." : "Retiré de vos favoris.");
    } catch (e) { appliquer(!ajout); notifier(e.message, "erreur"); }
  }, [ids, notifier]);
  const valeur = useMemo(() => ({ ids, basculer, actif }), [ids, basculer, actif]);
  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}

export function BoutonFavori({ id, nom, texte }) {
  const { ids, basculer, actif } = useFavoris();
  if (!actif) return null;
  const present = ids.has(id);
  const libelle = present ? "Retirer des favoris" : "Ajouter aux favoris";
  return <button type="button" className={texte ? "secondaire" : "coeur"} aria-pressed={present} aria-label={`${libelle} : ${nom}`} title={libelle} onClick={() => basculer(id)}>
    <Heart size={texte ? 16 : 18} fill={present ? "currentColor" : "none"} aria-hidden="true" />{texte && (present ? "Dans vos favoris" : "Favori")}</button>;
}
