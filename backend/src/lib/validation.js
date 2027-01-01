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
