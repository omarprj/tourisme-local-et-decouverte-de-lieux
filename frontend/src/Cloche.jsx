import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { afficherMoment, api } from "./api.js";

export default function Cloche() {
  const [donnees, setDonnees] = useState({ elements: [], nonLues: 0 });
  const [ouvert, setOuvert] = useState(false);
  const boite = useRef(null);
  useEffect(() => {
    const lire = () => { if (!document.hidden) api("/moi/notifications").then(setDonnees).catch(() => {}); };
    lire();
    const minuterie = setInterval(lire, 60000);
    return () => clearInterval(minuterie);
  }, []);
  useEffect(() => {
    if (!ouvert) return;
    const fermer = e => { if (e.key === "Escape" || (e.type === "pointerdown" && !boite.current.contains(e.target))) setOuvert(false); };
    document.addEventListener("pointerdown", fermer);
    document.addEventListener("keydown", fermer);
    return () => { document.removeEventListener("pointerdown", fermer); document.removeEventListener("keydown", fermer); };
  }, [ouvert]);
  function basculer() {
    if (!ouvert && donnees.nonLues) api("/moi/notifications/lues", { method: "POST" }).then(() => setDonnees(d => ({ ...d, nonLues: 0 }))).catch(() => {});
    setOuvert(!ouvert);
  }
  return <div className="cloche" ref={boite}>
    <button className="icone" aria-expanded={ouvert} aria-label={donnees.nonLues ? `Notifications : ${donnees.nonLues} non lue(s)` : "Notifications"} onClick={basculer}><Bell size={19} />{donnees.nonLues > 0 && <span className="compteur">{donnees.nonLues > 9 ? "9+" : donnees.nonLues}</span>}</button>
    {ouvert && <div className="deroulant"><h2>Notifications</h2>
      {donnees.elements.length ? <ul className="liste">{donnees.elements.map(n => <li key={n._id}><a href={`#${n.lien}`} onClick={() => setOuvert(false)} className={n.lu ? "" : "neuve"}>{n.texte}<small>{afficherMoment(n.date)}</small></a></li>)}</ul> : <p className="vide">Rien de nouveau.</p>}</div>}
  </div>;
}
