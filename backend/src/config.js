// Réglages lus une seule fois dans l'environnement. En production, l'API refuse de démarrer avec des secrets faibles.
import "dotenv/config";
import { randomBytes } from "node:crypto";

const env = process.env;
const production = env.NODE_ENV === "production";
const entier = (valeur, defaut) => (Number.isInteger(Number(valeur)) && Number(valeur) > 0 ? Number(valeur) : defaut);
const MOTS_DE_PASSE_FAIBLES = ["admin123", "password", "changeme", "motdepasse"];

export const config = {
  production,
  port: entier(env.PORT, 3000),
  mongoUri: env.MONGODB_URI ?? "mongodb://localhost:27017/g08_tourisme",
  // Adresse de l'interface, utilisée dans les liens des e-mails.
  urlPublique: (env.APP_URL || "http://localhost:5173").replace(/\/+$/, ""),
  // Autres origines autorisées à appeler l'API depuis un navigateur (vide : même origine seulement).
  origines: (env.CORS_ORIGINS ?? "").split(",").map(x => x.trim()).filter(Boolean),
  secret: env.APP_SECRET || randomBytes(32).toString("hex"),
  admin: {
    email: (env.APP_ADMIN_EMAIL || "admin@tourisme.local").toLowerCase(),
    motDePasse: env.APP_ADMIN_PASSWORD || "admin123"
  },
  limiteParMinute: entier(env.RATE_LIMIT, 600),
  jetonMetriques: env.METRICS_TOKEN || "",
  smtp: env.SMTP_URL || "",
  expediteur: env.MAIL_FROM || "Tourisme local <no-reply@tourisme.local>",
  dossierCourriers: env.MAIL_DIR || "courriers",
  cookieSecurise: (env.APP_URL ?? "").startsWith("https://")
};
// Sans serveur d'e-mail, exiger la vérification bloquerait tous les nouveaux comptes.
config.verificationRequise = env.EMAIL_VERIFICATION ? env.EMAIL_VERIFICATION === "requise" : Boolean(config.smtp);
config.motDePasseInitialFaible = MOTS_DE_PASSE_FAIBLES.includes(config.admin.motDePasse) || config.admin.motDePasse.length < 12;

export function verifierConfiguration() {
  if (!production) return;
  const problemes = [];
  if ((env.APP_SECRET ?? "").length < 32) problemes.push("APP_SECRET doit contenir au moins 32 caractères.");
  if (config.motDePasseInitialFaible) problemes.push("APP_ADMIN_PASSWORD doit contenir au moins 12 caractères et ne pas être un mot de passe courant.");
  if (!/^mongodb(\+srv)?:\/\/[^/@]+:[^/@]+@/.test(config.mongoUri)) problemes.push("MONGODB_URI doit contenir un utilisateur et un mot de passe.");
  if (!config.urlPublique.startsWith("https://")) problemes.push("APP_URL doit commencer par https://.");
  if (problemes.length) throw new Error(`Configuration de production refusée :\n- ${problemes.join("\n- ")}`);
}
