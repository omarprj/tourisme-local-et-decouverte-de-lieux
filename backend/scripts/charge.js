// Test de charge des lectures importantes.  npm run test:charge [-- utilisateurs secondes]
// Démarrez l'API avec RATE_LIMIT=100000 : sinon la protection contre les abus répond 429, ce qui est normal.
import { config } from "../src/config.js";

const base = process.env.API_URL ?? `http://localhost:${config.port}`;
const [utilisateurs = 20, secondes = 8] = process.argv.slice(2).map(Number);
const connexion = await fetch(`${base}/api/auth/login`, {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: config.admin.email, password: config.admin.motDePasse })
});
if (!connexion.ok) throw new Error(`Connexion impossible : ${connexion.status}`);
const { token } = await connexion.json();
const appeler = (chemin, options = {}) => fetch(`${base}/api${chemin}`, { ...options, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } });
const [visiteur] = await (await appeler("/visiteurs/activite")).json();
const [lieu] = await (await appeler("/lieux")).json();

const SCENARIOS = {
  "Recherche avancée": () => appeler("/lieux/recherche?recherche=musee&tri=note"),
  "Fiche d'un lieu": () => appeler(`/lieux/${lieu._id}/fiche`),
  "Tableau de bord": () => appeler("/dashboard/synthese"),
  "Recommandations": () => appeler(`/visiteurs/${visiteur._id}/recommandations`),
  "Lieux proches (Neo4j)": () => appeler("/dashboard/neo4j", { method: "POST", body: JSON.stringify({ lieuId: lieu._id }) })
};
const lignes = {};
for (const [nom, lancer] of Object.entries(SCENARIOS)) {
  const durees = [];
  let erreurs = 0;
  const debut = performance.now(), fin = debut + secondes * 1000;
  await Promise.all(Array.from({ length: utilisateurs }, async () => {
    while (performance.now() < fin) {
      const t = performance.now();
      try {
        const r = await lancer();
        await r.arrayBuffer();
        if (!r.ok) erreurs++;
      } catch { erreurs++; }
      durees.push(performance.now() - t);
    }
  }));
  durees.sort((a, b) => a - b);
  const centile = p => Math.round(durees[Math.min(durees.length - 1, Math.floor(durees.length * p))]);
  lignes[nom] = { requetes: durees.length, "requetes/s": Math.round(durees.length / ((performance.now() - debut) / 1000)), "mediane ms": centile(0.5), "p95 ms": centile(0.95), "max ms": centile(1), erreurs };
}
console.log(`${utilisateurs} utilisateurs simultanés, ${secondes} s par scénario`);
console.table(lignes);
if (Object.values(lignes).some(l => l.erreurs)) process.exitCode = 1;
