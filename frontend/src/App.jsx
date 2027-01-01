import { lazy, Suspense, useEffect, useState } from "react";
import { CalendarCheck, LayoutDashboard, LogOut, MapPinned, Menu, Route, Users } from "lucide-react";
import Acces, { Logo } from "./Acces.jsx";
import { api, renouveler, session } from "./api.js";
import { Avatar, Chargement, EtatSync, Notifications } from "./ui.jsx";

// Les cinq écrans du cahier des charges.
const P = {
  dashboard: ["Dashboard", LayoutDashboard, lazy(() => import("./pages/Dashboard.jsx"))],
  visiteurs: ["Visiteurs", Users, lazy(() => import("./pages/Visiteurs.jsx"))],
  catalogue: ["Lieux et catégories", MapPinned, lazy(() => import("./pages/Catalogue.jsx"))],
  visites: ["Visites", CalendarCheck, lazy(() => import("./pages/Visites.jsx"))],
  proximites: ["Proximités", Route, lazy(() => import("./pages/Proximites.jsx"))]
};
// Adresse interne : #page.
function lirePage() {
  const page = window.location.hash.slice(1);
  return page in P ? page : "dashboard";
}

function Coquille({ onQuitter }) {
  const [page, setPage] = useState(lirePage);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    const changer = () => { setMenu(false); setPage(lirePage()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", changer);
    return () => window.removeEventListener("hashchange", changer);
  }, []);
  const [titre, , Page] = P[page];
  useEffect(() => { document.title = `${titre} · Tourisme local`; }, [titre]);
  const compte = session.compte();
  return <>
    <a className="evitement" href="#contenu" onClick={e => { e.preventDefault(); document.getElementById("contenu").focus(); }}>Aller au contenu</a>
    <div className="coquille">
      <aside className={menu ? "ouvert" : ""}>
        <div className="marque"><Logo /><div><strong>Tourisme local</strong><small>Découverte de lieux</small></div></div>
        <nav aria-label="Navigation principale"><div><h2>Gestion</h2>
          {Object.entries(P).map(([cle, [libelle, Icone]]) => <a key={cle} href={`#${cle}`} className={cle === page ? "actif" : ""} aria-current={cle === page ? "page" : undefined}><Icone size={18} aria-hidden="true" />{libelle}</a>)}
        </div></nav>
        <div className="bas-menu">
          <EtatSync />
          <div className="compte"><Avatar nom={compte.nom} /><div><strong>{compte.nom}</strong><small>{compte.email}</small></div></div>
          <button className="quitter" onClick={onQuitter}><LogOut size={16} aria-hidden="true" />Se déconnecter</button>
        </div>
      </aside>
      {menu && <button className="voile" aria-label="Fermer le menu" onClick={() => setMenu(false)} />}
      <div className="principal">
        <div className="barre-haute">
          <button className="icone menu" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><Menu size={20} /></button>
          <span className="fil">{titre}</span>
        </div>
        <main className="contenu" id="contenu" tabIndex={-1}><Suspense fallback={<Chargement />}><Page key={page} /></Suspense></main>
      </div>
    </div>
  </>;
}

export default function App() {
  const [etat, setEtat] = useState("verification");
  const [message, setMessage] = useState("");
  useEffect(() => {
    document.documentElement.dataset.theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    renouveler().then(ok => setEtat(ok ? "connecte" : "dehors"));
    const expirer = () => { setMessage("Votre session a expiré. Reconnectez-vous."); setEtat("dehors"); };
    window.addEventListener("session-expiree", expirer);
    return () => window.removeEventListener("session-expiree", expirer);
  }, []);
  async function quitter() {
    await api("/auth/deconnexion", { method: "POST" }).catch(() => {});
    session.fermer();
    window.location.hash = "";
    setMessage("");
    setEtat("dehors");
  }
  if (etat === "verification") return <main className="message-seul" role="status" aria-label="Chargement"><Logo /></main>;
  if (etat === "dehors") return <Acces message={message} onConnecte={() => setEtat("connecte")} />;
  return <Notifications><Coquille key={session.compte()?.id} onQuitter={quitter} /></Notifications>;
}
