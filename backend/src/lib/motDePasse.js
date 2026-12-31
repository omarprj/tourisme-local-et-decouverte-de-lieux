// Le mot de passe n'est jamais stocké : seulement son empreinte scrypt avec un sel unique.
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const deriver = promisify(scrypt);

export async function hacher(motDePasse) {
  const sel = randomBytes(16);
  return `${sel.toString("hex")}:${(await deriver(motDePasse, sel, 64)).toString("hex")}`;
}

// Comparée quand le compte est inconnu, pour que la réponse prenne le même temps.
const empreinteFictive = await hacher(randomBytes(16).toString("hex"));

export async function verifier(motDePasse, empreinte) {
  const [sel, attendu] = (empreinte ?? empreinteFictive).split(":").map(x => Buffer.from(x, "hex"));
  return timingSafeEqual(await deriver(motDePasse, sel, 64), attendu) && Boolean(empreinte);
}

// Jetons aléatoires (session, e-mail) : la base ne contient que leur empreinte.
export const nouveauJeton = () => randomBytes(32).toString("base64url");
export const empreinteJeton = jeton => createHash("sha256").update(String(jeton)).digest("hex");
