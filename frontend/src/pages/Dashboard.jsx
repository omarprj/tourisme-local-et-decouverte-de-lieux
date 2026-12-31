import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, CalendarCheck, Download, FileText, MapPin, Minus, Star, Users } from "lucide-react";
import { estAdmin, jourLocal, telecharger } from "../api.js";
import { apparence } from "../categories.jsx";
import { Barres, CourbeMois, Donnees, RepartitionNotes, nomMois } from "../charts.jsx";
import { Chargement, Entete, Etoiles, Source, Vide, useDonnees, useNotifier } from "../ui.jsx";

const nombre = n => n.toLocaleString("fr-FR");
const decimal = n => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Evolution({ actuel, avant, points }) {
  if (!avant || actuel === null) return <small className="evolution">Pas de période comparable</small>;
  const ecart = points ? actuel - avant : (actuel - avant) / avant * 100;
  const nul = Math.abs(ecart) < 0.05;
  const Icone = nul ? Minus : ecart > 0 ? ArrowUpRight : ArrowDownRight;
  return <small className={`evolution ${nul ? "" : ecart > 0 ? "hausse" : "baisse"}`}><Icone size={14} aria-hidden="true" /><b>{ecart > 0 ? "+" : ""}{ecart.toLocaleString("fr-FR", { maximumFractionDigits: points ? 2 : 1 })}{points ? " pt" : " %"}</b> par rapport à la période précédente</small>;
}

const Indicateur = ({ libelle, valeur, Icone, children }) => <article className="panneau indicateur"><span className="pastille"><Icone size={18} aria-hidden="true" /></span><h2>{libelle}</h2><strong>{valeur}</strong>{children}</article>;

function debutParDefaut() {
  const d = new Date();
  return jourLocal(new Date(d.getFullYear(), d.getMonth() - 11, 1));
}

export default function Dashboard({ ouvrirLieu }) {
  const notifier = useNotifier();
  const [filtres, setFiltres] = useState({ debut: debutParDefaut(), fin: jourLocal(), ville: "", categorieId: "" });
  const requete = new URLSearchParams(Object.entries(filtres).filter(([, v]) => v)).toString();
  const [catalogue] = useDonnees("/lieux", "/categories");
  const [donnees] = useDonnees(`/dashboard?${requete}`, `/dashboard/synthese?${requete}`);
  if (!donnees || !catalogue) return <Chargement />;
  const [lieux, categories] = catalogue;
  const [{ visitesParMois, moyennesParLieu, totaux }, s] = donnees;
  const villes = [...new Set(lieux.map(l => l.ville))].sort((a, b) => a.localeCompare(b));
  const champ = nom => ({ value: filtres[nom], onChange: e => setFiltres({ ...filtres, [nom]: e.target.value }) });
  const exporter = (type, format = "csv") => telecharger(`/dashboard/export-${type}.${format}?${requete}`, `${type}.${format}`).catch(e => notifier(e.message, "erreur"));
  const finMois = new Date(filtres.fin); finMois.setDate(finMois.getDate() + 1);
  const mieuxNotes = moyennesParLieu.filter(l => l.count >= 10).slice(0, 8);
  return <>
    <Entete titre="Tableau de bord" texte="Fréquentation et satisfaction. Les visites et les notes de démonstration sont simulées.">
      {estAdmin() && <><button onClick={() => exporter("statistiques", "pdf")}><FileText size={16} aria-hidden="true" />Rapport PDF</button>
      <button className="secondaire" onClick={() => exporter("visites")}><Download size={16} aria-hidden="true" />Visites CSV</button>
      <button className="secondaire" onClick={() => exporter("statistiques")}><Download size={16} aria-hidden="true" />Statistiques CSV</button></>}
    </Entete>
    <dl className="mini totaux">{[["Lieux au catalogue", totaux.lieux], ["Visiteurs enregistrés", totaux.visiteurs], ["Visites au total", totaux.visites], ["Catégories", totaux.categories]].map(([t, n]) => <div key={t}><dt>{t}</dt><dd>{nombre(n)}</dd></div>)}</dl>
    <div className="panneau filtres">
      <label>Début<input type="date" {...champ("debut")} /></label>
      <label>Fin<input type="date" {...champ("fin")} /></label>
      <label>Ville<select {...champ("ville")}><option value="">Toutes</option>{villes.map(v => <option key={v}>{v}</option>)}</select></label>
      <label>Catégorie<select {...champ("categorieId")}><option value="">Toutes</option>{categories.map(c => <option key={c._id} value={c._id}>{c.nom}</option>)}</select></label>
    </div>
    <div className="indicateurs">
      <Indicateur libelle="Visites" valeur={nombre(s.actuel.visites)} Icone={CalendarCheck}><Evolution actuel={s.actuel.visites} avant={s.precedent.visites} /></Indicateur>
      <Indicateur libelle="Visiteurs actifs" valeur={nombre(s.actuel.visiteurs)} Icone={Users}><Evolution actuel={s.actuel.visiteurs} avant={s.precedent.visiteurs} /></Indicateur>
      <Indicateur libelle="Lieux visités" valeur={nombre(s.actuel.lieux)} Icone={MapPin}><Evolution actuel={s.actuel.lieux} avant={s.precedent.lieux} /></Indicateur>
      <Indicateur libelle="Note moyenne" valeur={s.actuel.moyenne === null ? "—" : `${decimal(s.actuel.moyenne)} / 5`} Icone={Star}><Evolution actuel={s.actuel.moyenne} avant={s.precedent.moyenne} points /></Indicateur>
    </div>
    {!s.actuel.visites ? <div className="panneau"><Vide>Aucune visite pour ces filtres. Élargissez la période ou la ville.</Vide></div> : <>
      <div className="grille-2-1">
        <article className="panneau"><h2>Visites par mois <Source base="MongoDB" /></h2>
          <CourbeMois points={visitesParMois} enCours={finMois.getDate() !== 1} />
          <Donnees entetes={["Mois", "Visites"]} lignes={visitesParMois.map(m => [nomMois(m.mois), nombre(m.count)])} />
        </article>
        <article className="panneau"><h2>Répartition des notes</h2><p className="aide">Part des visites selon la note donnée.</p><RepartitionNotes parNote={s.parNote} /></article>
      </div>
      <div className="deux">
        <article className="panneau"><h2>Visites par catégorie</h2><p className="aide">Nombre de visites et note moyenne.</p>
          <Barres lignes={s.parCategorie.map(c => { const { Icone } = apparence(c.nom); return { cle: c.nom, libelle: c.nom, valeur: c.visites, detail: `★ ${decimal(c.moyenne)}`, icone: <Icone size={16} aria-hidden="true" /> }; })} />
        </article>
        <article className="panneau"><h2>Visites par ville</h2><p className="aide">Cliquez sur une ville pour filtrer la page.</p>
          <Barres lignes={s.parVille.slice(0, 10).map(v => ({ cle: v.nom, libelle: v.nom, valeur: v.visites, detail: `★ ${decimal(v.moyenne)}`, onClick: () => setFiltres({ ...filtres, ville: filtres.ville === v.nom ? "" : v.nom }) }))} />
        </article>
      </div>
      <div className="deux">
        <article className="panneau"><h2>Lieux les plus fréquentés</h2><p className="aide">Sur la période choisie.</p>
          <ol className="liste classement">{s.lieuxFrequentes.map((l, i) => <li key={l.id}><button type="button" className="ligne" onClick={() => ouvrirLieu(l.id)}><b>{i + 1}</b><span><strong>{l.nom}</strong><small>{l.categorie} · {l.ville}</small></span><span>{nombre(l.visites)}</span></button></li>)}</ol>
        </article>
        <article className="panneau"><h2>Lieux les mieux notés</h2><p className="aide">Toutes les visites enregistrées, à partir de 10 visites.</p>
          {mieuxNotes.length ? <ol className="liste classement">{mieuxNotes.map((l, i) => <li key={l.lieuId}><button type="button" className="ligne" onClick={() => ouvrirLieu(l.lieuId)}><b>{i + 1}</b><span><strong>{l.nom}</strong><small>{l.ville} · {nombre(l.count)} visites</small></span><span className="note"><Etoiles note={l.moyenne} /><b>{decimal(l.moyenne)}</b></span></button></li>)}</ol> : <Vide>Pas encore assez de visites.</Vide>}
        </article>
      </div>
    </>}
  </>;
}
