import { useState } from "react";
import { CircleCheck, KeyRound, MailWarning, SlidersHorizontal, Trash2, UserRound } from "lucide-react";
import { ChampSecret } from "../Acces.jsx";
import { api, session } from "../api.js";
import { apparence } from "../categories.jsx";
import { Chargement, Confirmation, Entete, useDonnees, useNotifier } from "../ui.jsx";

function Bloc({ titre, Icone, bouton, onEnvoyer, children }) {
  const notifier = useNotifier();
  const [envoi, setEnvoi] = useState(false);
  async function soumettre(e) {
    e.preventDefault();
    setEnvoi(true);
    try { await onEnvoyer(); } catch (erreur) { notifier(erreur.message, "erreur"); }
    setEnvoi(false);
  }
  return <form className="panneau bloc-profil" onSubmit={soumettre}><h2><Icone size={18} aria-hidden="true" />{titre}</h2>{children}<button disabled={envoi}>{envoi ? "Un instant…" : bouton}</button></form>;
}

function Preferences({ initiales, categories, villes }) {
  const notifier = useNotifier();
  const [choix, setChoix] = useState(initiales);
  const basculer = (cle, v) => setChoix({ ...choix, [cle]: choix[cle].includes(v) ? choix[cle].filter(x => x !== v) : [...choix[cle], v] });
  return <Bloc titre="Mes préférences" Icone={SlidersHorizontal} bouton="Enregistrer mes préférences" onEnvoyer={async () => { await api("/moi/preferences", { method: "PUT", body: choix }); notifier("Préférences enregistrées."); }}>
    <p className="aide">Elles orientent vos recommandations, même sans visite.</p>
    <h3>Catégories</h3><div className="filtres-categories">{categories.map(c => { const { Icone, couleur } = apparence(c.nom); return <button type="button" key={c._id} className="puce categorie" style={{ "--teinte": couleur }} aria-pressed={choix.categories.includes(c._id)} onClick={() => basculer("categories", c._id)}><Icone size={14} aria-hidden="true" />{c.nom}</button>; })}</div>
    <h3>Villes</h3><div className="filtres-categories">{villes.map(v => <button type="button" key={v} className="puce categorie" style={{ "--teinte": "#17614a" }} aria-pressed={choix.villes.includes(v)} onClick={() => basculer("villes", v)}>{v}</button>)}</div>
  </Bloc>;
}

export default function Profil() {
  const notifier = useNotifier();
  const [donnees, recharger] = useDonnees("/moi", "/categories", "/lieux");
  if (!donnees) return <Chargement />;
  const [moi, categories, lieux] = donnees;
  return <Contenu key={moi.email} moi={moi} categories={categories} villes={[...new Set(lieux.map(l => l.ville))].sort((a, b) => a.localeCompare(b))} recharger={recharger} notifier={notifier} />;
}

function Contenu({ moi, categories, villes, recharger, notifier }) {
  const [identite, setIdentite] = useState({ nom: moi.nom, email: moi.email, password: "" });
  const [secret, setSecret] = useState({ actuel: "", nouveau: "", confirmation: "" });
  const [suppression, setSuppression] = useState(false);
  const champ = (objet, regler, nom) => ({ value: objet[nom], onChange: e => regler({ ...objet, [nom]: e.target.value }) });
  async function enregistrer() {
    const { password, ...reste } = identite;
    const profil = await api("/moi", { method: "PATCH", body: { ...reste, ...(password && { password }) } });
    session.modifier(profil);
    notifier(identite.email === moi.email ? "Profil enregistré." : "Profil enregistré. Un lien de confirmation part vers votre nouvelle adresse.");
    setIdentite({ ...identite, password: "" });
    recharger();
  }
  async function changer() {
    if (secret.nouveau !== secret.confirmation) throw new Error("Les deux mots de passe sont différents.");
    await api("/moi/mot-de-passe", { method: "PUT", body: { actuel: secret.actuel, nouveau: secret.nouveau } });
    session.modifier({ motDePasseInitial: false });
    setSecret({ actuel: "", nouveau: "", confirmation: "" });
    notifier("Mot de passe modifié. Vos autres appareils sont déconnectés.");
  }
  return <>
    <Entete titre="Mon profil" texte={moi.role === "admin" ? "Compte administrateur" : "Compte visiteur"} />
    {moi.emailVerifie ? <p className="alerte bonne"><CircleCheck size={17} aria-hidden="true" />Votre adresse e-mail est vérifiée.</p>
      : <p className="alerte"><MailWarning size={17} aria-hidden="true" /><span>Votre adresse e-mail n’est pas encore vérifiée. {moi.profilEnAttente && "Un profil de visiteur existe déjà avec cette adresse : vérifiez-la pour le retrouver. "}<button className="lien-texte souligne" onClick={() => api("/auth/renvoyer-verification", { method: "POST" }).then(() => notifier("Lien envoyé. Regardez vos e-mails."), e => notifier(e.message, "erreur"))}>Renvoyer le lien</button></span></p>}
    <div className="deux">
      <Bloc titre="Identité" Icone={UserRound} bouton="Enregistrer" onEnvoyer={enregistrer}>
        <label>Nom complet<input required maxLength={80} autoComplete="name" {...champ(identite, setIdentite, "nom")} /></label>
        <label>E-mail<input type="email" required autoComplete="email" {...champ(identite, setIdentite, "email")} /></label>
        {identite.email !== moi.email && <ChampSecret libelle="Mot de passe actuel" aide="Demandé pour changer d’adresse." autoComplete="current-password" {...champ(identite, setIdentite, "password")} />}
      </Bloc>
      <Bloc titre="Mot de passe" Icone={KeyRound} bouton="Changer le mot de passe" onEnvoyer={changer}>
        <ChampSecret libelle="Mot de passe actuel" autoComplete="current-password" {...champ(secret, setSecret, "actuel")} />
        <ChampSecret libelle="Nouveau mot de passe" minLength={8} aide="8 caractères au minimum." autoComplete="new-password" {...champ(secret, setSecret, "nouveau")} />
        <ChampSecret libelle="Confirmer" autoComplete="new-password" {...champ(secret, setSecret, "confirmation")} />
      </Bloc>
    </div>
    {moi.visiteurId && <Preferences initiales={moi.preferences} categories={categories} villes={villes} />}
    {moi.role !== "admin" && <article className="panneau zone-danger"><h2><Trash2 size={18} aria-hidden="true" />Supprimer mon compte</h2><p className="aide">Votre compte, vos favoris et vos commentaires seront effacés, ainsi que vos visites si votre profil a été créé avec ce compte.</p><button className="danger" onClick={() => setSuppression(true)}>Supprimer mon compte</button></article>}
    {suppression && <Confirmation message="Supprimer définitivement votre compte et vos données ? Cette action ne peut pas être annulée." onFermer={() => setSuppression(false)} onConfirmer={async () => { await api("/auth/compte", { method: "DELETE" }); window.location.replace("/"); }} />}
  </>;
}
