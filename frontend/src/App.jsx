import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Activity, CalendarCheck, CircleUser, Compass, Flag, Heart, House, LayoutDashboard, LogOut, Map as IconeCarte, MapPinned, Menu, Moon, Route, Search, SearchCheck, ShieldCheck, Sun, Users } from "lucide-react";
import Acces, { Logo, VerifierEmail } from "./Acces.jsx";
import { api, estAdmin, renouveler, session } from "./api.js";
import Cloche from "./Cloche.jsx";
import { FournisseurFavoris } from "./favoris.jsx";
import FicheLieu from "./FicheLieu.jsx";
import Recherche from "./Recherche.jsx";
import { Avatar, Chargement, EtatSync, Notifications } from "./ui.jsx";

// Chaque page est téléchargée à sa première ouverture.
const P = {
  accueil: ["Pour vous", House, lazy(() => import("./pages/Accueil.jsx"))],
  dashboard: ["Tableau de bord", LayoutDashboard, lazy(() => import("./pages/Dashboard.jsx"))],
  explorer: ["Explorer", SearchCheck, lazy(() => import("./pages/Explorer.jsx"))],
  carte: ["Carte", IconeCarte, lazy(() => import("./pages/CartePage.jsx"))],
  decouvertes: ["Découvertes", Compass, lazy(() => import("./pages/Decouvertes.jsx"))],
  favoris: ["Mes favoris", Heart, lazy(() => import("./pages/Favoris.jsx"))],
  "mes-visites": ["Mes visites", CalendarCheck, lazy(() => import("./pages/MesVisites.jsx"))],
  profil: ["Mon profil", CircleUser, lazy(() => import("./pages/Profil.jsx"))],
  catalogue: ["Lieux et catégories", MapPinned, lazy(() => import("./pages/Catalogue.jsx"))],
  visiteurs: ["Visiteurs", Users, lazy(() => import("./pages/Visiteurs.jsx"))],
  visites: ["Visites", CalendarCheck, lazy(() => import("./pages/Visites.jsx"))],
  proximites: ["Proximités", Route, lazy(() => import("./pages/Proximites.jsx"))],
  utilisateurs: ["Utilisateurs", ShieldCheck, lazy(() => import("./pages/Utilisateurs.jsx"))],
  moderation: ["Signalements et avis", Flag, lazy(() => import("./pages/Moderation.jsx"))],
  supervision: ["Supervision", Activity, lazy(() => import("./pages/Supervision.jsx"))]
};
const MENUS = {
  visiteur: [["Découvrir", ["accueil", "explorer", "carte", "decouvertes"]], ["Mon espace", ["favoris", "mes-visites", "profil"]], ["Statistiques", ["dashboard"]]],
  admin: [["Explorer", ["dashboard", "explorer", "carte", "decouvertes"]], ["Gérer", ["catalogue", "visiteurs", "visites", "proximites"]], ["Administration", ["utilisateurs", "moderation", "supervision", "profil"]]]
};
const menuActuel = () => MENUS[estAdmin() ? "admin" : "visiteur"];

// Adresse interne : #page ou #page/identifiant. #lieu/identifiant ouvre une fiche, par exemple depuis un lien partagé.
function lireAdresse() {
  const [page, id] = window.location.hash.slice(1).split("/");
  if (page === "lieu" && /^[0-9a-f]{24}$/i.test(id)) return { page: "explorer", lieu: id };
  return menuActuel().some(([, pages]) => pages.includes(page)) ? { page, id } : { page: menuActuel()[0][1][0] };
}

const themeInitial = () => localStorage.getItem("tourisme-theme") ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

function Coquille({ theme, changerTheme, onQuitter }) {
  const [adresse, setAdresse] = useState(lireAdresse);
  const [recherche, setRecherche] = useState(false);
  const [menu, setMenu] = useState(false);
  const [lieuOuvert, setLieuOuvert] = useState(adresse.lieu ?? null);
  const [, actualiser] = useState(0);
  const ouvrirLieu = useCallback(id => setLieuOuvert(id), []);
  useEffect(() => {
    const changer = () => {
      const suivante = lireAdresse();
      setMenu(false);
      if (suivante.lieu) return setLieuOuvert(suivante.lieu);
      setAdresse(suivante);
      window.scrollTo(0, 0);
    };
    const raccourci = e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setRecherche(true); } };
    const compteModifie = () => actualiser(n => n + 1);
    window.addEventListener("hashchange", changer);
    window.addEventListener("keydown", raccourci);
    window.addEventListener("compte-modifie", compteModifie);
    return () => {
      window.removeEventListener("hashchange", changer);
      window.removeEventListener("keydown", raccourci);
      window.removeEventListener("compte-modifie", compteModifie);
    };
  }, []);
  const [titre, , Page] = P[adresse.page];
  useEffect(() => { document.title = `${titre} · Tourisme local`; }, [titre]);
  function fermerLieu() {
    setLieuOuvert(null);
    // L'adresse partagée est remplacée, pour pouvoir rouvrir le même lien ensuite.
    if (window.location.hash.startsWith("#lieu/")) window.history.replaceState(null, "", `#${adresse.page}`);
  }
  const compte = session.compte();
  const pages = menuActuel().flatMap(([, cles]) => cles).map(cle => [cle, P[cle][0], P[cle][1]]);
  return <FournisseurFavoris>
    <a className="evitement" href="#contenu" onClick={e => { e.preventDefault(); document.getElementById("contenu").focus(); }}>Aller au contenu</a>
    <div className="coquille">
      <aside className={menu ? "ouvert" : ""}>
        <div className="marque"><Logo /><div><strong>Tourisme local</strong><small>Découverte de lieux</small></div></div>
        <nav aria-label="Navigation principale">{menuActuel().map(([groupe, cles]) => <div key={groupe}><h2>{groupe}</h2>
          {cles.map(cle => { const [libelle, Icone] = P[cle]; return <a key={cle} href={`#${cle}`} className={cle === adresse.page ? "actif" : ""} aria-current={cle === adresse.page ? "page" : undefined}><Icone size={18} aria-hidden="true" />{libelle}</a>; })}
        </div>)}</nav>
        <div className="bas-menu">
          {estAdmin() && <EtatSync />}
          <a className="compte" href="#profil"><Avatar nom={compte.nom} /><div><strong>{compte.nom}</strong><small>{estAdmin() ? "Administrateur" : "Visiteur"}</small></div></a>
          <button className="quitter" onClick={onQuitter}><LogOut size={16} aria-hidden="true" />Se déconnecter</button>
        </div>
      </aside>
      {menu && <button className="voile" aria-label="Fermer le menu" onClick={() => setMenu(false)} />}
      <div className="principal">
        <div className="barre-haute">
          <button className="icone menu" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><Menu size={20} /></button>
          <span className="fil">{titre}</span>
          <button className="ouvrir-recherche" onClick={() => setRecherche(true)}><Search size={16} aria-hidden="true" /><span>Rechercher un lieu, une ville…</span><kbd>Ctrl K</kbd></button>
          <Cloche />
          <button className="icone" onClick={changerTheme} aria-label={theme === "dark" ? "Passer en mode clair" : "Passer en mode sombre"}>{theme === "dark" ? <Sun size={19} /> : <Moon size={19} />}</button>
        </div>
        {compte.motDePasseInitial && <p className="alerte bandeau"><ShieldCheck size={17} aria-hidden="true" /><span>Vous utilisez le mot de passe initial de l’administrateur. <a href="#profil">Changez-le</a> avant de mettre l’application en ligne.</span></p>}
        <main className="contenu" id="contenu" tabIndex={-1}><Suspense fallback={<Chargement />}><Page key={adresse.page} id={adresse.id} ouvrirLieu={ouvrirLieu} /></Suspense></main>
      </div>
    </div>
    {recherche && <Recherche pages={pages} onFermer={() => setRecherche(false)} onLieu={ouvrirLieu} />}
    {lieuOuvert && <FicheLieu id={lieuOuvert} onOuvrir={ouvrirLieu} onFermer={fermerLieu} />}
  </FournisseurFavoris>;
}

export default function App() {
  const [etat, setEtat] = useState("verification");
  const [message, setMessage] = useState("");
  const [theme, setTheme] = useState(themeInitial);
  const [lienEmail, setLienEmail] = useState(() => window.location.hash.match(/^#verifier\/([\w-]+)/)?.[1]);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => {
    // Un lien de réinitialisation ouvre toujours son formulaire, même si une session existe.
    if (window.location.hash.startsWith("#reinitialiser/")) setEtat("dehors");
    else renouveler().then(ok => setEtat(ok ? "connecte" : "dehors"));
    const expirer = () => { setMessage("Votre session a expiré. Reconnectez-vous."); setEtat("dehors"); };
    window.addEventListener("session-expiree", expirer);
    return () => window.removeEventListener("session-expiree", expirer);
  }, []);
  function changerTheme() {
    const suivant = theme === "dark" ? "light" : "dark";
    localStorage.setItem("tourisme-theme", suivant);
    setTheme(suivant);
  }
  async function quitter() {
    await api("/auth/deconnexion", { method: "POST" }).catch(() => {});
    session.fermer();
    window.location.hash = "";
    setMessage("");
    setEtat("dehors");
  }
  if (lienEmail) return <VerifierEmail jeton={lienEmail} onFini={() => { window.location.hash = ""; setLienEmail(null); renouveler(); }} />;
  if (etat === "verification") return <main className="message-seul" role="status" aria-label="Chargement"><Logo /></main>;
  if (etat === "dehors") return <Acces message={message} onConnecte={() => setEtat("connecte")} />;
  return <Notifications><Coquille key={session.compte()?.id} theme={theme} changerTheme={changerTheme} onQuitter={quitter} /></Notifications>;
}
