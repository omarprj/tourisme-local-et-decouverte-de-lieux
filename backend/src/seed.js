import { ObjectId } from "mongodb";
import { db } from "./db.js";

const example = [
  { key: "culture", nom: "Culture" },
  { key: "nature", nom: "Nature" },
  { key: "gastronomie", nom: "Gastronomie" }
];

export async function seedDemo() {
  if (await db.collection("categories").countDocuments()) return;

  const categories = {};
  for (const item of example) {
    const _id = new ObjectId();
    categories[item.key] = _id;
    await db.collection("categories").insertOne({ _id, nom: item.nom });
  }

  const visiteurs = [
    { _id: new ObjectId("64a000000000000000000001"), nom: "Sara", email: "sara@example.com" },
    { _id: new ObjectId("64a000000000000000000002"), nom: "Amine", email: "amine@example.com" },
    { _id: new ObjectId("64a000000000000000000003"), nom: "Leila", email: "leila@example.com" }
  ];
  await db.collection("visiteurs").insertMany(visiteurs);

  const lieux = [
    { _id: new ObjectId("64b000000000000000000001"), nom: "Musée des arts", ville: "Casablanca", categorieId: categories.culture, description: "Collections artistiques locales." },
    { _id: new ObjectId("64b000000000000000000002"), nom: "Jardin botanique", ville: "Casablanca", categorieId: categories.nature, description: "Promenade et biodiversité." },
    { _id: new ObjectId("64b000000000000000000003"), nom: "Galerie L3", ville: "Casablanca", categorieId: categories.culture, description: "Expositions contemporaines." },
    { _id: new ObjectId("64b000000000000000000004"), nom: "Marché gourmand", ville: "Rabat", categorieId: categories.gastronomie, description: "Saveurs et producteurs locaux." }
  ];
  await db.collection("lieux").insertMany(lieux);

  await db.collection("proximites").insertMany([
    { _id: new ObjectId(), lieuAId: lieux[0]._id, lieuBId: lieux[1]._id },
    { _id: new ObjectId(), lieuAId: lieux[1]._id, lieuBId: lieux[2]._id }
  ]);

  const maintenant = new Date();
  const jours = [0, 2, 8, 32, 65];
  const visites = [
    { visiteurId: visiteurs[1]._id, lieuId: lieux[0]._id, date: new Date(maintenant.getTime() - jours[0] * 86400000), note: 5 },
    { visiteurId: visiteurs[1]._id, lieuId: lieux[1]._id, date: new Date(maintenant.getTime() - jours[2] * 86400000), note: 4 },
    { visiteurId: visiteurs[0]._id, lieuId: lieux[0]._id, date: new Date(maintenant.getTime() - jours[1] * 86400000), note: 5 },
    { visiteurId: visiteurs[0]._id, lieuId: lieux[1]._id, date: new Date(maintenant.getTime() - jours[3] * 86400000), note: 4 },
    { visiteurId: visiteurs[2]._id, lieuId: lieux[0]._id, date: new Date(maintenant.getTime() - jours[4] * 86400000), note: 3 }
  ].map(item => ({ ...item, _id: new ObjectId() }));
  await db.collection("visites").insertMany(visites);

  const operations = [
    visiteurs.map(v => ({ typeEntite: "Visiteur", entiteId: v._id.toString(), operation: "upsert", version: 1, refs: {}, etat: "pending", status: "pending", dateModification: new Date(), createdAt: new Date() })),
    lieux.map(l => ({ typeEntite: "Lieu", entiteId: l._id.toString(), operation: "upsert", version: 1, refs: { categorieId: l.categorieId.toString() }, etat: "pending", status: "pending", dateModification: new Date(), createdAt: new Date() })),
    Object.values(categories).map(id => ({ typeEntite: "Categorie", entiteId: id.toString(), operation: "upsert", version: 1, refs: {}, etat: "pending", status: "pending", dateModification: new Date(), createdAt: new Date() })),
    [...new Map(visites.map(v => [`${v.visiteurId}:${v.lieuId}`, v])).values()].map(v => ({
      typeEntite: "Visite", entiteId: `${v.visiteurId}:${v.lieuId}`, operation: "upsert",
      type: "visite.recalculer", visiteurId: v.visiteurId.toString(), lieuId: v.lieuId.toString(),
      version: 1, refs: { visiteurId: v.visiteurId.toString(), lieuId: v.lieuId.toString() },
      etat: "pending", status: "pending", dateModification: new Date(), createdAt: new Date()
    }))
  ].flat();
  await db.collection("sync").insertMany(operations);
}

const hexId = value => value.toString(16).padStart(24, "0");

export async function seedLargeDemo() {
  const categoryNames = ["Culture", "Nature", "Gastronomie", "Sport", "Plage", "Art", "Histoire", "Famille", "Shopping", "Bien-être"];
  const cities = ["Casablanca", "Rabat", "Marrakech", "Fès", "Tanger"];
  const existingCategories = await db.collection("categories").find({ nom: { $in: categoryNames } }).toArray();
  const existingByName = new Map(existingCategories.map(item => [item.nom, item]));
  const categories = categoryNames.map((nom, index) => ({
    _id: existingByName.get(nom)?._id ?? new ObjectId(hexId(0x650000000000000000000001n + BigInt(index))),
    nom
  }));
  const visitors = Array.from({ length: 200 }, (_, index) => ({
    _id: new ObjectId(hexId(0x651000000000000000000001n + BigInt(index))),
    nom: `Visiteur ${String(index + 1).padStart(3, "0")}`,
    email: `visiteur${index + 1}@tourisme.local`
  }));
  const places = Array.from({ length: 100 }, (_, index) => ({
    _id: new ObjectId(hexId(0x652000000000000000000001n + BigInt(index))),
    nom: `Lieu ${String(index + 1).padStart(3, "0")}`,
    ville: cities[Math.floor(index / 20)],
    categorieId: categories[(index * 7) % categories.length]._id,
    description: `Lieu touristique synthétique ${index + 1}.`
  }));

  await db.collection("categories").bulkWrite(categories.map(item => ({
    updateOne: { filter: { _id: item._id }, update: { $set: item }, upsert: true }
  })), { ordered: false });
  await db.collection("visiteurs").bulkWrite(visitors.map(item => ({
    updateOne: { filter: { _id: item._id }, update: { $set: item }, upsert: true }
  })), { ordered: false });
  await db.collection("lieux").bulkWrite(places.map(item => ({
    updateOne: { filter: { _id: item._id }, update: { $set: item }, upsert: true }
  })), { ordered: false });

  const dateAnchor = new Date("2026-12-14T12:00:00.000Z").getTime();
  const visits = Array.from({ length: 20000 }, (_, index) => {
    const visitor = visitors[(index * 37 + Math.floor(index / 19)) % visitors.length];
    const place = places[(index * 53 + index % 17) % places.length];
    return {
      _id: new ObjectId(hexId(0x653000000000000000000001n + BigInt(index))),
      visiteurId: visitor._id,
      lieuId: place._id,
      date: new Date(dateAnchor - ((index * 13) % 730) * 86400000),
      note: 1 + ((index * 29 + Math.floor(index / 7)) % 5)
    };
  });
  for (let offset = 0; offset < visits.length; offset += 1000) {
    await db.collection("visites").bulkWrite(
      visits.slice(offset, offset + 1000).map(item => ({
        updateOne: { filter: { _id: item._id }, update: { $set: item }, upsert: true }
      })),
      { ordered: false }
    );
  }

  const proximities = [];
  for (let index = 0; index < places.length - 1; index++) {
    if (places[index].ville === places[index + 1].ville) {
      proximities.push({
        _id: new ObjectId(hexId(0x654000000000000000000001n + BigInt(index))),
        lieuAId: places[index]._id,
        lieuBId: places[index + 1]._id
      });
    }
  }
  await db.collection("proximites").bulkWrite(proximities.map(item => ({
    updateOne: { filter: { _id: item._id }, update: { $set: item }, upsert: true }
  })), { ordered: false });

  const couples = new Map();
  for (const visit of visits) {
    const key = `${visit.visiteurId}:${visit.lieuId}`;
    if (!couples.has(key)) couples.set(key, { visiteurId: visit.visiteurId, lieuId: visit.lieuId });
  }
  const syncRows = [
    ...categories.map(item => ({ typeEntite: "Categorie", entiteId: item._id.toString(), operation: "upsert", refs: {} })),
    ...visitors.map(item => ({ typeEntite: "Visiteur", entiteId: item._id.toString(), operation: "upsert", refs: {} })),
    ...places.map(item => ({ typeEntite: "Lieu", entiteId: item._id.toString(), operation: "upsert", refs: { categorieId: item.categorieId.toString() } })),
    ...proximities.map(item => ({ typeEntite: "Proximite", entiteId: item._id.toString(), operation: "upsert", refs: { lieuAId: item.lieuAId.toString(), lieuBId: item.lieuBId.toString() } })),
    ...[...couples.values()].map(item => ({
      typeEntite: "Visite",
      entiteId: `${item.visiteurId}:${item.lieuId}`,
      type: "visite.recalculer",
      visiteurId: item.visiteurId.toString(),
      lieuId: item.lieuId.toString(),
      operation: "upsert",
      refs: { visiteurId: item.visiteurId.toString(), lieuId: item.lieuId.toString() }
    }))
  ].map((item, index) => ({
    ...item, version: index + 1, etat: "pending", status: "pending",
    seedDataset: "synthetic-v1", dateModification: new Date(), createdAt: new Date()
  }));
  for (let offset = 0; offset < syncRows.length; offset += 1000) {
    await db.collection("sync").bulkWrite(syncRows.slice(offset, offset + 1000).map(item => ({
      updateOne: {
        filter: { seedDataset: item.seedDataset, typeEntite: item.typeEntite, entiteId: item.entiteId },
        update: { $set: item },
        upsert: true
      }
    })), { ordered: false });
  }

  return { categories: categories.length, visiteurs: visitors.length, lieux: places.length, visites: visits.length, proximites: proximities.length };
}
