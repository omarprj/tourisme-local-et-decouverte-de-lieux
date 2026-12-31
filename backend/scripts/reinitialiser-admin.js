// Redonne l'accès au compte APP_ADMIN_EMAIL avec le mot de passe APP_ADMIN_PASSWORD, et ferme ses sessions.
import { config } from "../src/config.js";
import { client, connectDb, db } from "../src/db.js";
import { hacher } from "../src/lib/motDePasse.js";

await connectDb();
try {
  const { email, motDePasse } = config.admin;
  await db.collection("utilisateurs").updateOne({ email }, {
    $setOnInsert: { nom: "Administrateur", dateCreation: new Date() },
    $set: { role: "admin", actif: true, emailVerifie: true, motDePasse: await hacher(motDePasse), motDePasseInitial: config.motDePasseInitialFaible }
  }, { upsert: true });
  const compte = await db.collection("utilisateurs").findOne({ email });
  await db.collection("sessions").deleteMany({ compteId: compte._id });
  console.log(`Mot de passe réinitialisé pour ${email}.`);
} finally {
  await client.close();
}
