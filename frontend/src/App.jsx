import { useEffect, useState } from "react";
import { api, jeton } from "./api.js";
import Catalogue from "./pages/Catalogue.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Proximites from "./pages/Proximites.jsx";
import Supervision from "./pages/Supervision.jsx";
import Visiteurs from "./pages/Visiteurs.jsx";
import Visites from "./pages/Visites.jsx";
import { EtatSync, Icone, Notifications } from "./ui.jsx";

const PAGES = {
  dashboard: ["Tableau de bord", Dashboard],
  visiteurs: ["Visiteurs", Visiteurs],
  catalogue: ["Lieux et catégories", Catalogue],
  visites: ["Visites", Visites],
  proximites: ["Proximités", Proximites],
  supervision: ["Supervision", Supervision]
};

function Connexion({ onConnecte }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [erreur, setErreur] = useState("");
  async function soumettre(event) {
    event.preventDefault();
    try {
      jeton.ecrire((await api("/auth/login", { method: "POST", body: { email, password } })).token);
      onConnecte();
    } catch (e) {
      setErreur(e.message);
    }
  }
  return <main className="connexion">
    <section className="affiche">
      <span className="logo">TL</span>
      <h1>Tourisme local<br />et découverte de lieux</h1>
      <p>Gérez le catalogue et les visites, puis découvrez de nouveaux lieux à partir des goûts de chaque visiteur.</p>
    </section>
    <form onSubmit={soumettre}>
      <h2>Connexion</h2>
      <label>E-mail<input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label>Mot de passe<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label>
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
      <button>Se connecter</button>
    </form>
  </main>;
}

const pageDemandee = () => PAGES[window.location.hash.slice(1)] ? window.location.hash.slice(1) : "dashboard";

export default function App() {
  const [connecte, setConnecte] = useState(() => Boolean(jeton.lire()));
  const [page, setPage] = useState(pageDemandee);
  useEffect(() => {
    const changer = () => setPage(pageDemandee());
    const expirer = () => setConnecte(false);
    window.addEventListener("hashchange", changer);
    window.addEventListener("session-expiree", expirer);
    return () => {
      window.removeEventListener("hashchange", changer);
      window.removeEventListener("session-expiree", expirer);
    };
  }, []);
  if (!connecte) return <Connexion onConnecte={() => setConnecte(true)} />;
  const Page = PAGES[page][1];
  return <Notifications>
    <div className="coquille">
      <aside>
        <div className="marque"><span className="logo">TL</span><div><strong>Tourisme local</strong><small>Découverte de lieux</small></div></div>
        <nav>{Object.entries(PAGES).map(([cle, [libelle]]) => <a key={cle} href={`#${cle}`} className={cle === page ? "actif" : ""}><Icone nom={cle} />{libelle}</a>)}</nav>
        <EtatSync />
        <button className="quitter" onClick={() => { jeton.effacer(); setConnecte(false); }}><Icone nom="sortie" />Se déconnecter</button>
      </aside>
      <main className="contenu"><Page /></main>
    </div>
  </Notifications>;
}
