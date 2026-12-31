import { useEffect, useState } from "react";
import { Ban, MailCheck, Search, ShieldCheck, ShieldOff, Trash2, Undo2 } from "lucide-react";
import { afficherMoment, api, session } from "../api.js";
import { Avatar, Chargement, Confirmation, Entete, Pages, Vide, useDiffere, useDonnees, useNotifier } from "../ui.jsx";

export default function Utilisateurs() {
  const notifier = useNotifier();
  const [texte, setTexte] = useState("");
  const [role, setRole] = useState("");
  const [page, setPage] = useState(1);
  const [demande, setDemande] = useState(null);
  const recherche = useDiffere(texte);
  useEffect(() => { setPage(1); }, [recherche, role]);
  const [donnees, recharger] = useDonnees(`/utilisateurs?${new URLSearchParams({ recherche, role, page, limite: 12 })}`);
  const modifier = async (u, champs, message) => {
    try { await api(`/utilisateurs/${u._id}`, { method: "PATCH", body: champs }); notifier(message); recharger(); }
    catch (e) { notifier(e.message, "erreur"); }
  };
  const r = donnees?.[0];
  return <>
    <Entete titre="Utilisateurs" texte="Comptes de l’application : rôles, suspension et suppression." />
    <div className="panneau tableau">
      <div className="outils"><span className="recherche"><Search size={16} aria-hidden="true" /><input type="search" placeholder="Nom ou e-mail…" aria-label="Rechercher" value={texte} onChange={e => setTexte(e.target.value)} /></span>
        <select aria-label="Rôle" value={role} onChange={e => setRole(e.target.value)}><option value="">Tous les rôles</option><option value="admin">Administrateurs</option><option value="visiteur">Visiteurs</option></select></div>
      {!r ? <Chargement /> : !r.elements.length ? <Vide>Aucun compte ne correspond.</Vide> : <div className="defilement comptes"><table>
        <thead><tr><th>Compte</th><th>Rôle</th><th>État</th><th>Dernière connexion</th><th>Actions</th></tr></thead>
        <tbody>{r.elements.map(u => {
          const moi = u._id === session.compte().id, admin = u.role === "admin", actif = u.actif !== false;
          return <tr key={u._id}>
            <td><span className="personne"><Avatar nom={u.nom} /><span><strong>{u.nom}{moi && " (vous)"}</strong><small>{u.email}</small></span></span></td>
            <td data-titre="Rôle"><span className={admin ? "puce" : "puce neutre"}>{admin ? "Administrateur" : "Visiteur"}</span></td>
            <td data-titre="État">{!actif ? <span className="puce alerte-puce">Suspendu</span> : u.emailVerifie ? "Vérifié" : "E-mail non vérifié"}</td>
            <td data-titre="Connexion">{afficherMoment(u.derniereConnexion)}</td>
            <td data-titre="Actions">{!moi && <div className="actions-ligne">
              {!u.emailVerifie && <button className="discret" onClick={() => modifier(u, { emailVerifie: true }, "Adresse marquée comme vérifiée.")}><MailCheck size={15} aria-hidden="true" />Vérifier</button>}
              <button className="discret" onClick={() => setDemande({ titre: "Changer le rôle", bouton: "Confirmer", message: admin ? `Retirer les droits d’administration de ${u.nom} ?` : `Donner tous les droits d’administration à ${u.nom} ?`, agir: () => modifier(u, { role: admin ? "visiteur" : "admin" }, "Rôle modifié.") })}>{admin ? <ShieldOff size={15} aria-hidden="true" /> : <ShieldCheck size={15} aria-hidden="true" />}{admin ? "Rendre visiteur" : "Rendre admin"}</button>
              {actif ? <button className="discret" onClick={() => setDemande({ titre: "Suspendre le compte", bouton: "Suspendre", message: `${u.nom} sera déconnecté et ne pourra plus se connecter.`, agir: () => modifier(u, { actif: false }, "Compte suspendu.") })}><Ban size={15} aria-hidden="true" />Suspendre</button>
                : <button className="discret" onClick={() => modifier(u, { actif: true }, "Compte réactivé.")}><Undo2 size={15} aria-hidden="true" />Réactiver</button>}
              <button className="discret rouge" onClick={() => setDemande({ message: `Supprimer le compte de ${u.nom} ainsi que ses favoris, ses commentaires et les visites du profil créé avec ce compte ?`, agir: async () => { await api(`/utilisateurs/${u._id}`, { method: "DELETE" }); notifier("Compte supprimé."); recharger(); } })}><Trash2 size={15} aria-hidden="true" />Supprimer</button>
            </div>}</td></tr>;
        })}</tbody></table></div>}
      {r && <Pages {...r} onPage={setPage} />}
    </div>
    {demande && <Confirmation titre={demande.titre} bouton={demande.bouton} message={demande.message} onConfirmer={demande.agir} onFermer={() => setDemande(null)} />}
  </>;
}
