import { useState } from "react";
import { CircleCheck, Eye, EyeOff } from "lucide-react";
import { api, session } from "./api.js";

export const Logo = () => <img className="logo" src="/favicon.svg" alt="" width="40" height="40" />;

function ChampSecret({ libelle, ...reste }) {
  const [visible, setVisible] = useState(false);
  return <label>{libelle}<span className="champ-secret"><input type={visible ? "text" : "password"} required {...reste} />
    <button type="button" className="icone" aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button></span></label>;
}

// Connexion simple à l'interface de gestion.
export default function Acces({ onConnecte, message }) {
  const [valeurs, setValeurs] = useState({ email: "", password: "" });
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const champ = nom => ({ value: valeurs[nom], onChange: e => setValeurs({ ...valeurs, [nom]: e.target.value }) });

  async function soumettre(event) {
    event.preventDefault();
    setErreur("");
    setEnvoi(true);
    try {
      session.ouvrir(await api("/auth/login", { method: "POST", body: valeurs }));
      window.location.hash = "";
      return onConnecte();
    } catch (e) { setErreur(e.message); }
    setEnvoi(false);
  }

  return <main className="connexion">
    <section className="affiche">
      <div className="marque"><Logo /><strong>Tourisme local</strong></div>
      <div><h1>Le Maroc, un lieu après l’autre.</h1><p>Gérez les lieux, les visiteurs et les visites, et découvrez des suggestions adaptées à leurs goûts.</p></div>
      <small>Photo : Jemaa el-Fna, Marrakech, par Herokk (CC BY-SA 4.0)</small>
    </section>
    <form onSubmit={soumettre}>
      <div><h2>Connexion</h2><p className="aide">Interface de gestion.</p></div>
      {message && <p className="alerte bonne" role="status"><CircleCheck size={17} aria-hidden="true" />{message}</p>}
      <label>E-mail<input type="email" autoComplete="username" required {...champ("email")} /></label>
      <ChampSecret libelle="Mot de passe" autoComplete="current-password" {...champ("password")} />
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
      <button type="submit" disabled={envoi}>{envoi ? "Un instant…" : "Se connecter"}</button>
    </form>
  </main>;
}
