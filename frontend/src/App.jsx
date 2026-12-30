import { useCallback, useEffect, useState } from "react";
import { Activity, CalendarCheck, Compass, Eye, EyeOff, LayoutDashboard, LogOut, Map as IconeCarte, MapPinned, Menu, Moon, Route, Search, Sun, Users } from "lucide-react";
import { api, jeton, utilisateur } from "./api.js";
import FicheLieu from "./FicheLieu.jsx";
import Recherche from "./Recherche.jsx";
import CartePage from "./pages/CartePage.jsx";
import Catalogue from "./pages/Catalogue.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Decouvertes from "./pages/Decouvertes.jsx";
import Proximites from "./pages/Proximites.jsx";
import Supervision from "./pages/Supervision.jsx";
import Visiteurs from "./pages/Visiteurs.jsx";
import Visites from "./pages/Visites.jsx";
import { Avatar, EtatSync, Notifications } from "./ui.jsx";

const GROUPES = [
  ["Explorer", [
    ["dashboard", "Tableau de bord", LayoutDashboard, Dashboard],
    ["carte", "Carte", IconeCarte, CartePage],
    ["decouvertes", "Découvertes", Compass, Decouvertes]
  ]],
  ["Gérer", [
    ["catalogue", "Lieux et catégories", MapPinned, Catalogue],
    ["visiteurs", "Visiteurs", Users, Visiteurs],
    ["visites", "Visites", CalendarCheck, Visites],
    ["proximites", "Proximités", Route, Proximites]
  ]],
  ["Système", [["supervision", "Supervision", Activity, Supervision]]]
];
const PAGES = GROUPES.flatMap(([, pages]) => pages);

export const Logo = () => <img className="logo" src="/favicon.svg" alt="" width="40" height="40" />;

// Connexion et inscription partagent le même écran.
function Acces({ onConnecte }) {
  const [inscription, setInscription] = useState(() => window.location.hash === "#inscription");
  const [valeurs, setValeurs] = useState({ nom: "", email: "", password: "", confirmation: "" });
  const [visible, setVisible] = useState(false);
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const champ = nom => ({ required: true, value: valeurs[nom], onChange: e => setValeurs({ ...valeurs, [nom]: e.target.value }) });
  function basculer() {
    window.history.replaceState(null, "", inscription ? "#" : "#inscription");
    setInscription(!inscription);
    setErreur("");
    setValeurs({ ...valeurs, password: "", confirmation: "" });
  }
  async function soumettre(event) {
    event.preventDefault();
    if (inscription && valeurs.password !== valeurs.confirmation) return setErreur("Les deux mots de passe sont différents.");
    setErreur("");
    setEnvoi(true);
    try {
      const { nom, email, password } = valeurs;
      const session = await api(inscription ? "/auth/register" : "/auth/login", { method: "POST", body: inscription ? { nom, email, password } : { email, password } });
      jeton.ecrire(session.token);
      utilisateur.ecrire(session.utilisateur);
      window.location.hash = "dashboard";
      onConnecte();
    } catch (e) {
      setErreur(e.message);
      setEnvoi(false);
    }
  }
  const type = visible ? "text" : "password";
  return <main className="connexion">
    <section className="affiche">
      <div className="marque"><Logo /><strong>Tourisme local</strong></div>
      <div>
        <h1>Le Maroc, un lieu après l’autre.</h1>
        <p>Gérez le catalogue et les visites, puis découvrez de nouveaux lieux à partir des goûts de chaque visiteur.</p>
      </div>
      <small>Photo : Jemaa el-Fna, Marrakech, par Herokk (CC BY-SA 4.0)</small>
    </section>
    <form onSubmit={soumettre} key={inscription ? "inscription" : "connexion"}>
      <div><h2>{inscription ? "Créer un compte" : "Connexion"}</h2><p className="aide">{inscription ? "Vous pourrez consulter, ajouter et modifier. Les suppressions restent réservées à l’administrateur." : "Accédez à votre espace de gestion."}</p></div>
      {inscription && <label>Nom complet<input autoComplete="name" maxLength={80} {...champ("nom")} /></label>}
      <label>E-mail<input type="email" autoComplete="username" {...champ("email")} /></label>
      <label>Mot de passe<span className="champ-secret"><input type={type} minLength={inscription ? 8 : undefined} autoComplete={inscription ? "new-password" : "current-password"} {...champ("password")} /><button type="button" className="icone" aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button></span>{inscription && <small>8 caractères au minimum.</small>}</label>
      {inscription && <label>Confirmer le mot de passe<input type={type} autoComplete="new-password" {...champ("confirmation")} /></label>}
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
      <button disabled={envoi}>{envoi ? "Un instant…" : inscription ? "Créer mon compte" : "Se connecter"}</button>
      <p className="bascule">{inscription ? "Vous avez déjà un compte ?" : "Pas encore de compte ?"} <button type="button" className="discret" onClick={basculer}>{inscription ? "Se connecter" : "Créer un compte"}</button></p>
    </form>
  </main>;
}

// Adresse interne : #page ou #page/identifiant.
function lireAdresse() {
  const [page, id] = window.location.hash.slice(1).split("/");
  return PAGES.some(([cle]) => cle === page) ? { page, id } : { page: "dashboard" };
}

const themeInitial = () => localStorage.getItem("tourisme-theme") ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

export default function App() {
  const [connecte, setConnecte] = useState(() => Boolean(jeton.lire()));
  const [adresse, setAdresse] = useState(lireAdresse);
  const [theme, setTheme] = useState(themeInitial);
  const [recherche, setRecherche] = useState(false);
  const [menu, setMenu] = useState(false);
  const [lieuOuvert, setLieuOuvert] = useState(null);
  const ouvrirLieu = useCallback(id => setLieuOuvert(id), []);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => {
    const changer = () => { setAdresse(lireAdresse()); setMenu(false); window.scrollTo(0, 0); };
    const expirer = () => setConnecte(false);
    const raccourci = e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if (jeton.lire()) setRecherche(true); } };
    window.addEventListener("hashchange", changer);
    window.addEventListener("session-expiree", expirer);
    window.addEventListener("keydown", raccourci);
    return () => {
      window.removeEventListener("hashchange", changer);
      window.removeEventListener("session-expiree", expirer);
      window.removeEventListener("keydown", raccourci);
    };
  }, []);
  if (!connecte) return <Acces onConnecte={() => setConnecte(true)} />;
  const [, titre, , Page] = PAGES.find(([cle]) => cle === adresse.page);
  const compte = utilisateur.lire();
  function basculer() {
    const suivant = theme === "dark" ? "light" : "dark";
    localStorage.setItem("tourisme-theme", suivant);
    setTheme(suivant);
  }
  return <Notifications>
    <div className="coquille">
      <aside className={menu ? "ouvert" : ""}>
        <div className="marque"><Logo /><div><strong>Tourisme local</strong><small>Découverte de lieux</small></div></div>
        <nav aria-label="Navigation principale">{GROUPES.map(([groupe, pages]) => <div key={groupe}><h2>{groupe}</h2>
          {pages.map(([cle, libelle, Icone]) => <a key={cle} href={`#${cle}`} className={cle === adresse.page ? "actif" : ""} aria-current={cle === adresse.page ? "page" : undefined}><Icone size={18} aria-hidden="true" />{libelle}</a>)}
        </div>)}</nav>
        <EtatSync />
        {compte && <div className="compte"><Avatar nom={compte.nom} /><div><strong>{compte.nom}</strong><small>{compte.role === "admin" ? "Administrateur" : "Membre"}</small></div></div>}
        <button className="quitter" onClick={() => { jeton.effacer(); setConnecte(false); }}><LogOut size={16} aria-hidden="true" />Se déconnecter</button>
      </aside>
      <div className="principal">
        <div className="barre-haute">
          <button className="icone menu" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><Menu size={20} /></button>
          <span className="fil">{titre}</span>
          <button className="ouvrir-recherche" onClick={() => setRecherche(true)}><Search size={16} aria-hidden="true" /><span>Rechercher un lieu, un visiteur…</span><kbd>Ctrl K</kbd></button>
          <button className="icone" onClick={basculer} aria-label={theme === "dark" ? "Passer en mode clair" : "Passer en mode sombre"}>{theme === "dark" ? <Sun size={19} /> : <Moon size={19} />}</button>
        </div>
        <main className="contenu"><Page key={adresse.page} id={adresse.id} ouvrirLieu={ouvrirLieu} /></main>
      </div>
    </div>
    {recherche && <Recherche pages={PAGES} onFermer={() => setRecherche(false)} onLieu={ouvrirLieu} />}
    {lieuOuvert && <FicheLieu id={lieuOuvert} onOuvrir={ouvrirLieu} onFermer={() => setLieuOuvert(null)} />}
  </Notifications>;
}
