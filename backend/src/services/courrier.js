// Envoi d'e-mails par SMTP (SMTP_URL). Sans serveur configuré, en développement, chaque message
// est écrit dans le dossier MAIL_DIR pour pouvoir suivre le lien qu'il contient.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import nodemailer from "nodemailer";
import { config } from "../config.js";
import { journal } from "../lib/journal.js";

const transport = config.smtp ? nodemailer.createTransport(config.smtp) : null;

export async function envoyer({ a, sujet, texte }) {
  try {
    if (transport) await transport.sendMail({ from: config.expediteur, to: a, subject: sujet, text: texte });
    else if (config.production) journal.alerte("E-mail non envoyé : SMTP_URL n'est pas configuré.", { sujet });
    else {
      await mkdir(config.dossierCourriers, { recursive: true });
      const fichier = path.join(config.dossierCourriers, `${Date.now()}-${a.replace(/[^a-z0-9.@-]/gi, "_")}.txt`);
      await writeFile(fichier, `À : ${a}\nSujet : ${sujet}\n\n${texte}\n`, { mode: 0o600 });
      journal.info("E-mail écrit dans un fichier (aucun SMTP configuré).", { fichier });
    }
  } catch (erreur) {
    journal.erreur("Envoi d'e-mail impossible.", { erreur, sujet });
  }
}
