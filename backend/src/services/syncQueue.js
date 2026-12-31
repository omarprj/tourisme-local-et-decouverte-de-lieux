// File d'opérations (collection `sync`) écrite dans la même transaction que la donnée métier.
import { db, transaction } from "../db.js";

async function reserverVersions(nombre, session) {
  const compteur = await db.collection("compteurs").findOneAndUpdate(
    { _id: "sync" },
    { $inc: { valeur: nombre } },
    { upsert: true, returnDocument: "after", session }
  );
  return compteur.valeur - nombre + 1;
}

function document(operation, version) {
  return {
    typeEntite: operation.typeEntite,
    entiteId: String(operation.entiteId),
    operation: operation.operation ?? "upsert",
    refs: operation.refs ?? {},
    version,
    etat: "pending",
    dateModification: new Date()
  };
}

export async function enfiler(session, ...operations) {
  const premiere = await reserverVersions(operations.length, session);
  await db.collection("sync").insertMany(
    operations.map((operation, index) => document(operation, premiere + index)),
    { session }
  );
}

export function operationVisite(visiteurId, lieuId) {
  const refs = { visiteurId: String(visiteurId), lieuId: String(lieuId) };
  return { typeEntite: "Visite", entiteId: `${refs.visiteurId}:${refs.lieuId}`, refs };
}

export function operationFavori(visiteurId, lieuId) {
  return { ...operationVisite(visiteurId, lieuId), typeEntite: "Favori" };
}

// Import initial (ou reconstruction) du graphe : nœuds d'abord, relations ensuite.
export async function enfilerToutLeGraphe() {
  const [categories, visiteurs, lieux, proximites, couples, favoris] = await Promise.all([
    db.collection("categories").find({}, { projection: { _id: 1 } }).toArray(),
    db.collection("visiteurs").find({}, { projection: { _id: 1 } }).toArray(),
    db.collection("lieux").find({}, { projection: { _id: 1 } }).toArray(),
    db.collection("proximites").find({}).toArray(),
    db.collection("visites").aggregate([{ $group: { _id: { v: "$visiteurId", l: "$lieuId" } } }]).toArray(),
    db.collection("favoris").find({}).toArray()
  ]);
  const operations = [
    ...categories.map(c => ({ typeEntite: "Categorie", entiteId: c._id })),
    ...visiteurs.map(v => ({ typeEntite: "Visiteur", entiteId: v._id })),
    ...lieux.map(l => ({ typeEntite: "Lieu", entiteId: l._id })),
    ...proximites.map(p => ({
      typeEntite: "Proximite",
      entiteId: p._id,
      refs: { lieuAId: String(p.lieuAId), lieuBId: String(p.lieuBId) }
    })),
    ...couples.map(({ _id }) => operationVisite(_id.v, _id.l)),
    ...favoris.map(f => operationFavori(f.visiteurId, f.lieuId))
  ];
  for (let debut = 0; debut < operations.length; debut += 500) {
    await transaction(session => enfiler(session, ...operations.slice(debut, debut + 500)));
  }
  return operations.length;
}
