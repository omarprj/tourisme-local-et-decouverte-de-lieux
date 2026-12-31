import { ObjectId } from "mongodb";
import { HttpError } from "../errors.js";

export function lireId(valeur, libelle = "Identifiant") {
  if (typeof valeur !== "string" || !/^[0-9a-f]{24}$/i.test(valeur)) {
    throw new HttpError(400, `${libelle} : identifiant invalide.`);
  }
  return new ObjectId(valeur);
}

export function lireTexte(valeur, libelle, { max = 120, facultatif = false } = {}) {
  const texte = typeof valeur === "string" ? valeur.trim() : "";
  if (!texte && !facultatif) throw new HttpError(400, `${libelle} : champ requis.`);
  if (texte.length > max) throw new HttpError(400, `${libelle} : ${max} caractères au maximum.`);
  return texte;
}

// Coordonnée facultative : null si elle est vide.
export function lireCoordonnee(valeur, libelle, max) {
  if (valeur === undefined || valeur === null || valeur === "") return null;
  const nombre = Number(valeur);
  if (!Number.isFinite(nombre) || Math.abs(nombre) > max) throw new HttpError(400, `${libelle} invalide.`);
  return nombre;
}

export function lireEmail(valeur) {
  const email = lireTexte(valeur, "E-mail", { max: 200 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "E-mail invalide.");
  return email;
}

export function lireNote(valeur) {
  if (!Number.isInteger(valeur) || valeur < 1 || valeur > 5) {
    throw new HttpError(400, "La note doit être un entier compris entre 1 et 5.");
  }
  return valeur;
}

export function lireMotDePasse(valeur) {
  if (typeof valeur !== "string" || valeur.length < 8 || valeur.length > 200) {
    throw new HttpError(400, "Le mot de passe doit contenir au moins 8 caractères.");
  }
  return valeur;
}

export function lireChoix(valeur, libelle, choix) {
  if (!choix.includes(valeur)) throw new HttpError(400, `${libelle} : valeur invalide.`);
  return valeur;
}

export function lireBooleen(valeur, libelle) {
  if (typeof valeur !== "boolean") throw new HttpError(400, `${libelle} : valeur invalide.`);
  return valeur;
}

// Adresse web facultative. Seuls http(s) sont acceptés : « javascript: » serait une faille XSS.
export function lireUrl(valeur, libelle, { httpsSeul = false } = {}) {
  const texte = lireTexte(valeur, libelle, { max: 500, facultatif: true });
  if (!texte) return "";
  const url = URL.canParse(texte) ? new URL(texte) : null;
  if (!url || !(url.protocol === "https:" || (url.protocol === "http:" && !httpsSeul))) {
    throw new HttpError(400, `${libelle} : adresse ${httpsSeul ? "https://" : "http(s)://"} attendue.`);
  }
  return url.href;
}

export function lirePagination(query, limiteMax = 100) {
  const lire = (valeur, defaut, max) => {
    if (valeur === undefined || valeur === "") return defaut;
    const n = Number(valeur);
    if (!Number.isInteger(n) || n < 1 || n > max) throw new HttpError(400, "Pagination invalide.");
    return n;
  };
  return { page: lire(query.page, 1, 100000), limite: lire(query.limite, 24, limiteMax) };
}

export const paginer = (elements, total, { page, limite }) => ({
  elements, total, page, pages: Math.max(1, Math.ceil(total / limite))
});

// Refuse les clés d'opérateurs MongoDB (« $ne », « a.b ») où qu'elles soient dans le corps de la requête.
export function refuserOperateurs(valeur, profondeur = 0) {
  if (profondeur > 6) throw new HttpError(400, "Données trop imbriquées.");
  if (valeur === null || typeof valeur !== "object") return;
  for (const [cle, contenu] of Object.entries(valeur)) {
    if (/^\$|\.|^__proto__$/.test(cle)) throw new HttpError(400, "Nom de champ interdit.");
    refuserOperateurs(contenu, profondeur + 1);
  }
}

export function aujourdhui() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: process.env.APP_TIMEZONE ?? "Africa/Casablanca" }).format(new Date());
}

export function lireJour(valeur, libelle = "Date") {
  const date = typeof valeur === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valeur) ? new Date(`${valeur}T00:00:00.000Z`) : null;
  if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== valeur) {
    throw new HttpError(400, `${libelle} invalide (format attendu : AAAA-MM-JJ).`);
  }
  return date;
}

export function lireDateVisite(valeur) {
  const date = lireJour(valeur, "Date de visite");
  if (valeur > aujourdhui()) throw new HttpError(400, "La date de visite ne peut pas être future.");
  return date;
}

export const echapperRegex = valeur => String(valeur).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
