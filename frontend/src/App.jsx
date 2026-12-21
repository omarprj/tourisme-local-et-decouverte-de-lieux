import { useEffect, useState } from "react";

async function api(url, options = {}) {
  const reponse = await fetch(url, {
    headers: { "Content-Type": "application/json", ...options.headers },
    ...options
  });
  if (!reponse.ok) {
    const data = await reponse.json().catch(() => ({}));
    throw new Error(data.erreur ?? "La requête a échoué.");
  }
  if (reponse.status === 204) return null;
  return reponse.json();
}

const pages = [
  ["visiteurs", "Visiteurs"],
  ["lieux", "Lieux"],
  ["categories", "Catégories"],
  ["visites", "Visites"],
  ["proximites", "Proximités"],
  ["dashboard", "Dashboard"]
];

function Login({ onLogin }) {
  const [email, setEmail] = useState("admin@tourisme.local");
  const [password, setPassword] = useState("admin123");
  const [erreur, setErreur] = useState("");
  async function submit(event) {
    event.preventDefault();
    try {
      await api("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
      onLogin();
    } catch (error) {
      setErreur(error.message);
    }
  }
  return (
    <main className="login-page">
      <form className="login-card" onSubmit={submit}>
        <p className="eyebrow">Administration locale</p>
        <h1>Tourisme & découvertes</h1>
        <p>Accès à la gestion du catalogue et des visites.</p>
        <label>E-mail<input type="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label>Mot de passe<input type="password" value={password} onChange={e => setPassword(e.target.value)} /></label>
        {erreur && <p className="error">{erreur}</p>}
        <button>Se connecter</button>
      </form>
    </main>
  );
}

function Empty({ texte }) {
  return <p className="empty">{texte}</p>;
}

function Visiteurs() {
  const [items, setItems] = useState([]);
  const [nom, setNom] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const load = () => api("/api/visiteurs").then(setItems).catch(error => setMessage(error.message));
  useEffect(() => { load(); }, []);
  async function submit(event) {
    event.preventEvent?.();
    event.preventDefault();
    try { await api("/api/visiteurs", { method: "POST", body: JSON.stringify({ nom, email }) }); setNom(""); setEmail(""); setMessage("Visiteur enregistré."); load(); }
    catch (error) { setMessage(error.message); }
  }
  async function remove(item) {
    if (!window.confirm(`Supprimer ${item.nom} ?`)) return;
    try { await api(`/api/visiteurs/${item._id}`, { method: "DELETE" }); setMessage("Visiteur supprimé."); load(); }
    catch (error) { setMessage(error.message); }
  }
  async function modify(item) {
    const nom = window.prompt("Nouveau nom", item.nom);
    if (nom === null) return;
    const email = window.prompt("Nouvel e-mail", item.email);
    if (email === null) return;
    try { await api(`/api/visiteurs/${item._id}`, { method: "PATCH", body: JSON.stringify({ nom, email }) }); setMessage("Visiteur modifié."); load(); }
    catch (error) { setMessage(error.message); }
  }
  return (
    <section>
      <SectionHead title="Visiteurs" text="Gérer les profils et sélectionner un visiteur pour consulter son historique." />
      <div className="grid-two">
        <form className="panel form" onSubmit={submit}>
          <h2>Nouveau visiteur</h2>
          <label>Nom<input value={nom} onChange={e => setNom(e.target.value)} required /></label>
          <label>E-mail<input type="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
          {message && <p className="notice">{message}</p>}
          <button>Ajouter</button>
        </form>
        <div className="panel">
          <h2>Liste des visiteurs</h2>
          {!items.length ? <Empty texte="Aucun visiteur enregistré." /> : <div className="cards">
            {items.map(item => <article className="card" key={item._id}><div><strong>{item.nom}</strong><span>{item.email}</span></div><div className="card-actions"><button className="secondary" onClick={() => modify(item)}>Modifier</button><button className="danger" onClick={() => remove(item)}>Supprimer</button></div></article>)}
          </div>}
        </div>
      </div>
    </section>
  );
}

function Categories() {
  const [items, setItems] = useState([]);
  const [nom, setNom] = useState("");
  const [message, setMessage] = useState("");
  const load = () => api("/api/categories").then(setItems).catch(error => setMessage(error.message));
  useEffect(() => { load(); }, []);
  async function submit(event) {
    event.preventDefault();
    try { await api("/api/categories", { method: "POST", body: JSON.stringify({ nom }) }); setNom(""); setMessage("Catégorie enregistrée."); load(); }
    catch (error) { setMessage(error.message); }
  }
  async function remove(item) {
    if (!window.confirm(`Supprimer ${item.nom} ?`)) return;
    try { await api(`/api/categories/${item._id}`, { method: "DELETE" }); setMessage("Catégorie supprimée."); load(); }
    catch (error) { setMessage(error.message); }
  }
  async function modify(item) {
    const nom = window.prompt("Nouveau nom", item.nom);
    if (nom === null) return;
    try { await api(`/api/categories/${item._id}`, { method: "PATCH", body: JSON.stringify({ nom }) }); setMessage("Catégorie modifiée."); load(); }
    catch (error) { setMessage(error.message); }
  }
  return <section>
    <SectionHead title="Lieux et catégories" text="Maintenir le catalogue commun des catégories." />
    <div className="grid-two">
      <form className="panel form" onSubmit={submit}><h2>Nouvelle catégorie</h2><label>Nom<input value={nom} onChange={e => setNom(e.target.value)} required /></label>{message && <p className="notice">{message}</p>}<button>Ajouter</button></form>
      <div className="panel"><h2>Catégories</h2>{items.length ? <div className="chips">{items.map(item => <article className="chip" key={item._id}><strong>{item.nom}</strong><div><button className="link" onClick={() => modify(item)}>Modifier</button><button className="link-danger" onClick={() => remove(item)}>Retirer</button></div></article>)}</div> : <Empty texte="Aucune catégorie." />}</div>
    </div>
  </section>;
}

function Lieux() {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [nom, setNom] = useState("");
  const [ville, setVille] = useState("");
  const [categorieId, setCategorieId] = useState("");
  const [description, setDescription] = useState("");
  const [lieuEnCours, setLieuEnCours] = useState(null);
  const [recherche, setRecherche] = useState("");
  const [filtreVille, setFiltreVille] = useState("");
  const [filtreCategorie, setFiltreCategorie] = useState("");
  const [message, setMessage] = useState("");
  async function load() {
    try {
      const [lieux, cats] = await Promise.all([api("/api/lieux"), api("/api/categories")]);
      setItems(lieux); setCategories(cats);
    } catch (error) { setMessage(error.message); }
  }
  useEffect(() => { load(); }, []);
  function resetFormulaire() {
    setLieuEnCours(null);
    setNom("");
    setVille("");
    setCategorieId("");
    setDescription("");
  }
  async function submit(event) {
    event.preventDefault();
    try {
      const edition = Boolean(lieuEnCours);
      await api(edition ? `/api/lieux/${lieuEnCours._id}` : "/api/lieux", {
        method: edition ? "PATCH" : "POST",
        body: JSON.stringify({ nom, ville, categorieId, description })
      });
      resetFormulaire();
      setMessage(edition ? "Lieu modifié." : "Lieu enregistré.");
      await load();
    }
    catch (error) { setMessage(error.message); }
  }
  async function remove(item) {
    if (!window.confirm(`Supprimer ${item.nom} ?`)) return;
    try { await api(`/api/lieux/${item._id}`, { method: "DELETE" }); setMessage("Lieu supprimé."); load(); }
    catch (error) { setMessage(error.message); }
  }
  async function modify(item) {
    setLieuEnCours(item);
    setNom(item.nom);
    setVille(item.ville);
    setCategorieId(item.categorieId);
    setDescription(item.description ?? "");
    setMessage("");
  }
  const visibles = items.filter(item =>
    `${item.nom} ${item.ville}`.toLowerCase().includes(recherche.toLowerCase())
    && (!filtreVille || item.ville.toLowerCase() === filtreVille.toLowerCase())
    && (!filtreCategorie || item.categorieId === filtreCategorie)
  );
  const villes = [...new Set(items.map(item => item.ville))].sort();
  return <section>
    <SectionHead title="Lieux" text="Ajouter, rechercher, modifier et supprimer les lieux du catalogue." />
    <div className="grid-two">
      <form className="panel form" onSubmit={submit}>
        <h2>{lieuEnCours ? "Modifier le lieu" : "Nouveau lieu"}</h2>
        <label>Nom<input value={nom} onChange={e => setNom(e.target.value)} required /></label>
        <label>Ville<input value={ville} onChange={e => setVille(e.target.value)} required /></label>
        <label>Catégorie<select value={categorieId} onChange={e => setCategorieId(e.target.value)} required><option value="">Choisir</option>{categories.map(c => <option value={c._id} key={c._id}>{c.nom}</option>)}</select></label>
        <label>Description<textarea value={description} onChange={e => setDescription(e.target.value)} /></label>
        {message && <p className="notice">{message}</p>}
        <div className="form-actions">
          <button>{lieuEnCours ? "Enregistrer les modifications" : "Ajouter le lieu"}</button>
          {lieuEnCours && <button type="button" className="secondary" onClick={resetFormulaire}>Annuler</button>}
        </div>
      </form>
      <div className="panel">
        <h2>Catalogue</h2>
        <label>Rechercher<input value={recherche} onChange={e => setRecherche(e.target.value)} placeholder="Nom ou ville" /></label>
        <div className="line filter-line">
          <label>Ville<select value={filtreVille} onChange={e => setFiltreVille(e.target.value)}><option value="">Toutes les villes</option>{villes.map(item => <option key={item}>{item}</option>)}</select></label>
          <label>Catégorie<select value={filtreCategorie} onChange={e => setFiltreCategorie(e.target.value)}><option value="">Toutes</option>{categories.map(c => <option value={c._id} key={c._id}>{c.nom}</option>)}</select></label>
        </div>
        {visibles.length ? <div className="cards">{visibles.map(item => <article className="card place" key={item._id}><div><strong>{item.nom}</strong><span>{item.ville} · {categories.find(c => c._id === item.categorieId)?.nom ?? "Catégorie"}</span><small>{item.description}</small></div><div className="card-actions"><button className="secondary" onClick={() => modify(item)}>Modifier</button><button className="danger" onClick={() => remove(item)}>Supprimer</button></div></article>)}</div> : <Empty texte="Aucun lieu ne correspond." />}
      </div>
    </div>
  </section>;
}

function Visites() {
  const [visiteurs, setVisiteurs] = useState([]);
  const [lieux, setLieux] = useState([]);
  const [visites, setVisites] = useState([]);
  const [visiteurId, setVisiteurId] = useState("");
  const [lieuId, setLieuId] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("5");
  const [message, setMessage] = useState("");
  async function load() {
    try {
      const [vs, ls] = await Promise.all([api("/api/visiteurs"), api("/api/lieux")]);
      setVisiteurs(vs); setLieux(ls);
    } catch (error) { setMessage(error.message); }
  }
  useEffect(() => { load(); }, []);
  async function charger() {
    try { setVisites(await api(`/api/visites?visiteurId=${encodeURIComponent(visiteurId)}`)); setMessage(""); }
    catch (error) { setMessage(error.message); }
  }
  useEffect(() => { if (visiteurId) charger(); else setVisites([]); }, [visiteurId]);
  async function submit(event) {
    event.preventDefault();
    try { await api("/api/visites", { method: "POST", body: JSON.stringify({ visiteurId, lieuId, date, note: Number(note) }) }); setMessage("Visite enregistrée."); charger(); }
    catch (error) { setMessage(error.message); }
  }
  async function patchDateNote(item) {
    const nouvelleDate = window.prompt("Nouvelle date (AAAA-MM-JJ)", new Date(item.date).toISOString().slice(0, 10));
    if (!nouvelleDate) return;
    const nouvelleNote = window.prompt("Nouvelle note (1 à 5)", String(item.note));
    if (nouvelleNote === null) return;
    try { await api(`/api/visites/${item._id}`, { method: "PATCH", body: JSON.stringify({ date: nouvelleDate, note: Number(nouvelleNote) }) }); setMessage("Visite corrigée."); charger(); }
    catch (error) { setMessage(error.message); }
  }
  async function remove(item) {
    if (!window.confirm("Supprimer cette saisie ?")) return;
    try { await api(`/api/visites/${item._id}`, { method: "DELETE" }); setMessage("Visite supprimée."); charger(); }
    catch (error) { setMessage(error.message); }
  }
  return <section>
    <SectionHead title="Visites" text="Enregistrer, consulter, corriger ou supprimer les visites." />
    <div className="grid-two">
      <form className="panel form" onSubmit={submit}>
        <h2>Nouvelle visite</h2>
        <label>Visiteur<select value={visiteurId} onChange={e => setVisiteurId(e.target.value)} required><option value="">Choisir</option>{visiteurs.map(v => <option value={v._id} key={v._id}>{v.nom}</option>)}</select></label>
        <label>Lieu<select value={lieuId} onChange={e => setLieuId(e.target.value)} required><option value="">Choisir</option>{lieux.map(l => <option value={l._id} key={l._id}>{l.nom}</option>)}</select></label>
        <div className="line"><label>Date<input type="date" value={date} max={new Date().toISOString().slice(0, 10)} onChange={e => setDate(e.target.value)} required /></label><label>Note<select value={note} onChange={e => setNote(e.target.value)}>{[1,2,3,4,5].map(n => <option key={n}>{n}</option>)}</select></label></div>
        {message && <p className="notice">{message}</p>}<button>Enregistrer</button>
      </form>
      <div className="panel"><h2>Historique</h2>{!visites.length ? <Empty texte="Sélectionnez un visiteur." /> : <div className="visits">{visites.map(item => <article key={item._id}><div><strong>{lieux.find(l => l._id === item.lieuId)?.nom ?? item.lieuId}</strong><span>{new Date(item.date).toLocaleDateString("fr-FR")}</span></div><b>{item.note}/5</b><button className="secondary" onClick={() => patchDateNote(item)}>Corriger</button><button className="danger" onClick={() => remove(item)}>Supprimer</button></article>)}</div>}</div>
    </div>
  </section>;
}

function Proximites() {
  const [lieux, setLieux] = useState([]);
  const [items, setItems] = useState([]);
  const [lieuAId, setLieuAId] = useState("");
  const [lieuBId, setLieuBId] = useState("");
  const [message, setMessage] = useState("");
  async function load() {
    try { const [ls, ps] = await Promise.all([api("/api/lieux"), api("/api/proximites")]); setLieux(ls); setItems(ps); }
    catch (error) { setMessage(error.message); }
  }
  useEffect(() => { load(); }, []);
  async function submit(event) {
    event.preventDefault();
    try { await api("/api/proximites", { method: "POST", body: JSON.stringify({ lieuAId, lieuBId }) }); setLieuAId(""); setLieuBId(""); setMessage("Proximité enregistrée."); load(); }
    catch (error) { setMessage(error.message); }
  }
  async function remove(item) {
    try { await api(`/api/proximites/${item._id}`, { method: "DELETE" }); setMessage("Proximité retirée."); load(); }
    catch (error) { setMessage(error.message); }
  }
  return <section><SectionHead title="Proximités" text="Définir les liens entre lieux proches d’une même ville." /><div className="grid-two">
    <form className="panel form" onSubmit={submit}><h2>Nouvelle proximité</h2><label>Premier lieu<select value={lieuAId} onChange={e => setLieuAId(e.target.value)} required><option value="">Choisir</option>{lieux.map(l => <option value={l._id} key={l._id}>{l.nom} — {l.ville}</option>)}</select></label><label>Deuxième lieu<select value={lieuBId} onChange={e => setLieuBId(e.target.value)} required><option value="">Choisir</option>{lieux.map(l => <option value={l._id} key={l._id}>{l.nom} — {l.ville}</option>)}</select></label>{message && <p className="notice">{message}</p>}<button>Ajouter le lien</button></form>
    <div className="panel"><h2>Réseau</h2>{items.length ? <div className="cards">{items.map(item => <article className="card" key={item._id}><div><strong>{lieux.find(l => l._id === item.lieuAId)?.nom ?? item.lieuAId}</strong><span>↔ {lieux.find(l => l._id === item.lieuBId)?.nom ?? item.lieuBId}</span></div><button className="danger" onClick={() => remove(item)}>Retirer</button></article>)}</div> : <Empty texte="Aucune proximité." />}</div>
  </div></section>;
}

function Dashboard() {
  const [visiteurs, setVisiteurs] = useState([]);
  const [lieux, setLieux] = useState([]);
  const [categories, setCategories] = useState([]);
  const [visiteurId, setVisiteurId] = useState("");
  const [visiteurA, setVisiteurA] = useState("");
  const [visiteurB, setVisiteurB] = useState("");
  const [lieuId, setLieuId] = useState("");
  const [ville, setVille] = useState("");
  const [categorieId, setCategorieId] = useState("");
  const [debut, setDebut] = useState("");
  const [fin, setFin] = useState("");
  const [mongo, setMongo] = useState(null);
  const [neo, setNeo] = useState(null);
  const [message, setMessage] = useState("");
  useEffect(() => {
    Promise.all([api("/api/visiteurs"), api("/api/lieux"), api("/api/categories")])
      .then(([vs, ls, cs]) => { setVisiteurs(vs); setLieux(ls); setCategories(cs); })
      .catch(error => setMessage(error.message));
  }, []);
  function filtresQuery() {
    const params = new URLSearchParams();
    if (debut) params.set("debut", debut);
    if (fin) params.set("fin", fin);
    if (ville.trim()) params.set("ville", ville.trim());
    if (categorieId) params.set("categorieId", categorieId);
    return params.toString();
  }
  async function chargerMongo() {
    try { setMongo(await api(`/api/dashboard?${filtresQuery()}`)); }
    catch (error) { setMessage(error.message); }
  }
  useEffect(() => { chargerMongo(); }, []);
  async function chargerNeo() {
    try { setNeo(await api("/api/dashboard/neo4j", { method: "POST", body: JSON.stringify({ visiteurId, visiteurA, visiteurB, lieuId, ville, categorieId }) })); }
    catch (error) { setMessage(error.message); }
  }
  function telecharger(type) {
    window.location.href = `/api/dashboard/${type}.csv?${filtresQuery()}`;
  }
  const maxMonthly = Math.max(1, ...(mongo?.visitesParMois ?? []).map(row => row.count));
  return <section><SectionHead title="Dashboard" text="Statistiques MongoDB et découvertes Neo4j avec l’origine de chaque résultat." />
    <div className="dashboard-controls panel">
      <label>Période — début<input type="date" value={debut} onChange={e => setDebut(e.target.value)} /></label>
      <label>Période — fin<input type="date" value={fin} onChange={e => setFin(e.target.value)} /></label>
      <label>Ville<input value={ville} onChange={e => setVille(e.target.value)} placeholder="Toutes les villes" /></label>
      <label>Catégorie<select value={categorieId} onChange={e => setCategorieId(e.target.value)}><option value="">Toutes</option>{categories.map(c => <option value={c._id} key={c._id}>{c.nom}</option>)}</select></label>
      <button onClick={chargerMongo}>Actualiser MongoDB</button>
      <div className="export-actions"><button className="secondary" onClick={() => telecharger("export-visites")}>Exporter les visites CSV</button><button className="secondary" onClick={() => telecharger("export-statistiques")}>Exporter les stats CSV</button></div>
    </div>
    {mongo && <div className="stats">
      <article className="panel"><div className="source">MongoDB</div><h2>Visites par mois</h2>{mongo.visitesParMois.length ? <><div className="bar-chart" role="img" aria-label="Graphique des visites par mois">{mongo.visitesParMois.map(row => <div className="bar-column" key={row.mois}><span>{row.count}</span><div className="bar" style={{ height: `${Math.max(4, row.count / maxMonthly * 100)}%` }} /><small>{row.mois}</small></div>)}</div><ul className="metric-list">{mongo.visitesParMois.map(row => <li key={row.mois}><span>{row.mois}</span><strong>{row.count}</strong></li>)}</ul></> : <Empty texte="Aucune visite dans la période." />}</article>
      <article className="panel"><div className="source">MongoDB</div><h2>Notes moyennes</h2>{mongo.moyennesParLieu.length ? <ul className="metric-list">{mongo.moyennesParLieu.map(row => <li key={row.lieuId}><span>{row.nom}<small>{row.count} visite(s)</small></span><strong>{row.moyenne}/5</strong></li>)}</ul> : <Empty texte="Aucune moyenne disponible." />}</article>
    </div>}
    <div className="panel discovery">
      <h2>Découvertes Neo4j</h2>
      <div className="discovery-controls">
        <label>Visiteur<select value={visiteurId} onChange={e => setVisiteurId(e.target.value)}><option value="">Choisir</option>{visiteurs.map(v => <option value={v._id} key={v._id}>{v.nom}</option>)}</select></label>
        <label>Lieu de départ<select value={lieuId} onChange={e => setLieuId(e.target.value)}><option value="">Choisir</option>{lieux.map(l => <option value={l._id} key={l._id}>{l.nom}</option>)}</select></label>
        <label>Ville<input value={ville} onChange={e => setVille(e.target.value)} placeholder="Facultatif" /></label>
        <label>Catégorie<select value={categorieId} onChange={e => setCategorieId(e.target.value)}><option value="">Toutes</option>{categories.map(c => <option value={c._id} key={c._id}>{c.nom}</option>)}</select></label>
        <label>Historique A<select value={visiteurA} onChange={e => setVisiteurA(e.target.value)}><option value="">Choisir</option>{visiteurs.map(v => <option value={v._id} key={v._id}>{v.nom}</option>)}</select></label>
        <label>Historique B<select value={visiteurB} onChange={e => setVisiteurB(e.target.value)}><option value="">Choisir</option>{visiteurs.map(v => <option value={v._id} key={v._id}>{v.nom}</option>)}</select></label>
        <button onClick={chargerNeo}>Explorer</button>
      </div>
      {neo?.sync && <p className="sync-state">{neo.sync.pending ? `${neo.sync.pending} opération(s) en attente` : "Synchronisation à jour"} · Dernière synchronisation : {neo.sync.derniereSynchronisation ? new Date(neo.sync.derniereSynchronisation).toLocaleString("fr-FR") : "jamais"}</p>}
      {neo?.message && <p className="notice">{neo.message}</p>}
      {neo && <div className="neo-results">
        {neo.categoriesAppreciees && <Result title="Catégories appréciées" items={neo.categoriesAppreciees.map(x => ({ nom: x.nom, detail: `${x.categorie} · ${x.ville}`, badge: `${x.lieuxApprecies} lieu(x)` }))} />}
        {neo.lieuxProches && <Result title="Lieux proches" items={neo.lieuxProches.map(x => ({ nom: x.nom, detail: x.ville, badge: `${x.distance} lien(s)` }))} />}
        {neo.visiteursCommuns && <Result title="Visiteurs aux lieux communs" items={neo.visiteursCommuns.map(x => ({ nom: x.nom, detail: "Historique partagé", badge: `${x.commun} lieu(x)` }))} />}
        {neo.historiquesCommuns && <Result title="Comparaison des historiques" items={neo.historiquesCommuns.map(x => ({ nom: x.nom, detail: x.ville, badge: "Commun" }))} />}
      </div>}
    </div>
    {message && <p className="error">{message}</p>}
  </section>;
}

function Result({ title, items }) {
  return <article><h3>{title}</h3>{items.length ? <div className="cards">{items.map((item, index) => <div className="result-card" key={index}><div><strong>{item.nom}</strong><span>{item.detail}</span></div><b>{item.badge}</b></div>)}</div> : <Empty texte="Aucun résultat ne correspond." />}</article>;
}

function SectionHead({ title, text }) {
  return <header className="section-head"><p className="eyebrow">Catalogue touristique</p><h1>{title}</h1><p>{text}</p></header>;
}

export default function App() {
  const [auth, setAuth] = useState(() => sessionStorage.getItem("tourisme-auth") === "1");
  const [page, setPage] = useState("visiteurs");
  if (!auth) return <Login onLogin={() => { sessionStorage.setItem("tourisme-auth", "1"); setAuth(true); }} />;
  return <div className="app-shell">
    <aside>
      <div className="brand"><span>TL</span><div><strong>Tourisme local</strong><small>Découverte de lieux</small></div></div>
      <nav>{pages.map(([key, label]) => <button className={page === key ? "active" : ""} key={key} onClick={() => setPage(key)}>{label}</button>)}</nav>
      <button className="logout" onClick={() => { sessionStorage.removeItem("tourisme-auth"); setAuth(false); }}>Se déconnecter</button>
    </aside>
    <main className="content">
      {page === "visiteurs" && <Visiteurs />}
      {page === "lieux" && <Lieux />}
      {page === "categories" && <Categories />}
      {page === "visites" && <Visites />}
      {page === "proximites" && <Proximites />}
      {page === "dashboard" && <Dashboard />}
    </main>
  </div>;
}
