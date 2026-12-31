// Métriques au format Prometheus : durée des requêtes et état de la synchronisation.
import client from "prom-client";
import { journal } from "./journal.js";

export const registre = new client.Registry();
client.collectDefaultMetrics({ register: registre });

const duree = new client.Histogram({
  name: "http_duree_secondes", help: "Durée des requêtes HTTP", labelNames: ["methode", "route", "statut"],
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5], registers: [registre]
});
const sync = new client.Gauge({ name: "sync_operations", help: "Opérations de synchronisation par état", labelNames: ["etat"], registers: [registre] });
const retard = new client.Gauge({ name: "sync_retard_secondes", help: "Âge de la plus ancienne opération en attente", registers: [registre] });

export function noterSync(detail) {
  sync.set({ etat: "en_attente" }, detail.enAttente);
  sync.set({ etat: "a_reprendre" }, detail.aReprendre);
  sync.set({ etat: "echec" }, detail.echecs);
  retard.set(detail.retardSecondes);
}

export function mesurerRequetes(req, res, next) {
  const debut = process.hrtime.bigint();
  res.on("finish", () => {
    const secondes = Number(process.hrtime.bigint() - debut) / 1e9;
    // Le modèle de route, pas l'adresse : les identifiants ne multiplient pas les séries.
    const route = req.route ? `${req.baseUrl}${req.route.path === "/" ? "" : req.route.path}` : "autre";
    duree.observe({ methode: req.method, route, statut: res.statusCode }, secondes);
    const details = { id: req.id, methode: req.method, route, statut: res.statusCode, ms: Math.round(secondes * 1000) };
    if (secondes > 2) journal.alerte("Requête lente.", details);
    else journal.debug("Requête.", details);
  });
  next();
}
