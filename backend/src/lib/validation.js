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
