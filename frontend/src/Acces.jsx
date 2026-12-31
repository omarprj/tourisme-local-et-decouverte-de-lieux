import { useEffect, useState } from "react";
import { CircleCheck, Eye, EyeOff } from "lucide-react";
import { api, session } from "./api.js";

export const Logo = () => <img className="logo" src="/favicon.svg" alt="" width="40" height="40" />;

export function ChampSecret({ libelle, aide, ...reste }) {
  const [visible, setVisible] = useState(false);
  return <label>{libelle}<span className="champ-secret"><input type={visible ? "text" : "password"} required {...reste} />
    <button type="button" className="icone" aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button></span>{aide && <small>{aide}</small>}</label>;
}

const TEXTES = {
  connexion: ["Connexion", "Retrouvez vos favoris, vos visites et vos recommandations.", "Se connecter"],
  inscription: ["Créer un compte", "Gardez vos lieux favoris et recevez des idées adaptées à vos goûts.", "Créer mon compte"],
  oubli: ["Mot de passe oublié", "Indiquez votre e-mail : vous recevrez un lien valable une heure.", "Envoyer le lien"],
  reinitialiser: ["Nouveau mot de passe", "Choisissez un nouveau mot de passe pour votre compte.", "Enregistrer"]
};
const modeInitial = () => {
  const cle = window.location.hash.slice(1).split("/")[0];
  return cle in TEXTES ? cle : "connexion";
};

// Connexion, inscription et mot de passe oublié partagent le même écran.
export default function Acces({ onConnecte, message }) {
  const [mode, setMode] = useState(modeInitial);
  const [valeurs, setValeurs] = useState({ nom: "", email: "", password: "", confirmation: "" });
  const [erreur, setErreur] = useState("");
  const [info, setInfo] = useState(message ?? "");
  const [envoi, setEnvoi] = useState(false);
  const [cible] = useState(() => window.location.hash);
  const champ = nom => ({ required: true, value: valeurs[nom], onChange: e => setValeurs({ ...valeurs, [nom]: e.target.value }) });
  const [titre, texte, bouton] = TEXTES[mode];
  const nouveau = mode === "inscription" || mode === "reinitialiser";

  function changer(suivant, texteInfo = "") {
    window.history.replaceState(null, "", suivant === "connexion" ? "#" : `#${suivant}`);
    setMode(suivant);
    setErreur("");
    setInfo(texteInfo);
    setValeurs({ ...valeurs, password: "", confirmation: "" });
  }

  async function soumettre(event) {
    event.preventDefault();
    if (nouveau && valeurs.password !== valeurs.confirmation) return setErreur("Les deux mots de passe sont différents.");
    setErreur("");
    setEnvoi(true);
    const { nom, email, password } = valeurs;
    try {
      if (mode === "oubli") changer("connexion", (await api("/auth/mot-de-passe-oublie", { method: "POST", body: { email } })).message);
      else if (mode === "reinitialiser") {
        await api("/auth/reinitialiser", { method: "POST", body: { jeton: window.location.hash.split("/")[1], password } });
        changer("connexion", "Mot de passe modifié. Vous pouvez vous connecter.");
      } else {
        session.ouvrir(await api(mode === "inscription" ? "/auth/register" : "/auth/login", { method: "POST", body: mode === "inscription" ? { nom, email, password } : { email, password } }));
        // Un lien partagé (#lieu/…) reste ouvert après la connexion.
        if (!/^#(lieu|carte|explorer)\//.test(cible)) window.location.hash = "";
        else window.location.hash = cible;
        return onConnecte();
      }
    } catch (e) { setErreur(e.message); }
    setEnvoi(false);
  }

  return <main className="connexion">
    <section className="affiche">
      <div className="marque"><Logo /><strong>Tourisme local</strong></div>
      <div><h1>Le Maroc, un lieu après l’autre.</h1><p>Explorez les lieux, notez vos visites et découvrez où aller ensuite selon vos goûts.</p></div>
      <small>Photo : Jemaa el-Fna, Marrakech, par Herokk (CC BY-SA 4.0)</small>
    </section>
    <form onSubmit={soumettre} key={mode}>
      <div><h2>{titre}</h2><p className="aide">{texte}</p></div>
      {info && <p className="alerte bonne" role="status"><CircleCheck size={17} aria-hidden="true" />{info}</p>}
      {mode === "inscription" && <label>Nom complet<input autoComplete="name" maxLength={80} {...champ("nom")} /></label>}
      {mode !== "reinitialiser" && <label>E-mail<input type="email" autoComplete="username" {...champ("email")} /></label>}
      {mode !== "oubli" && <ChampSecret libelle="Mot de passe" minLength={nouveau ? 8 : undefined} autoComplete={nouveau ? "new-password" : "current-password"} aide={nouveau && "8 caractères au minimum."} {...champ("password")} />}
      {nouveau && <ChampSecret libelle="Confirmer le mot de passe" autoComplete="new-password" {...champ("confirmation")} />}
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
      <button type="submit" disabled={envoi}>{envoi ? "Un instant…" : bouton}</button>
      {mode === "connexion" && <p className="bascule"><button type="button" className="discret" onClick={() => changer("oubli")}>Mot de passe oublié ?</button></p>}
      <p className="bascule">{mode === "connexion" ? "Pas encore de compte ?" : mode === "inscription" ? "Vous avez déjà un compte ?" : ""} <button type="button" className="discret" onClick={() => changer(mode === "connexion" ? "inscription" : "connexion")}>{mode === "connexion" ? "Créer un compte" : "Se connecter"}</button></p>
    </form>
  </main>;
}

// Lien reçu par e-mail : #verifier/jeton.
const verifications = new Map();
export function VerifierEmail({ jeton, onFini }) {
  const [etat, setEtat] = useState(null);
  useEffect(() => {
    // Le lien ne sert qu'une fois : le résultat est partagé si React monte deux fois le composant.
    if (!verifications.has(jeton)) verifications.set(jeton, api("/auth/verifier-email", { method: "POST", body: { jeton } }).then(() => ({ bon: true }), e => ({ erreur: e.message })));
    verifications.get(jeton).then(setEtat);
  }, [jeton]);
  return <main className="message-seul"><Logo /><h1>{!etat ? "Vérification…" : etat.bon ? "Adresse vérifiée" : "Lien inutilisable"}</h1>
    <p>{etat?.bon ? "Votre adresse e-mail est confirmée." : etat?.erreur}</p>{etat && <button onClick={onFini}>Continuer</button>}</main>;
}
