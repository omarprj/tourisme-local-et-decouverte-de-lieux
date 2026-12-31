// Rapport PDF des statistiques de la période choisie (texte et barres vectorielles, sans navigateur).
import PDFDocument from "pdfkit";

const BLEU = "#17614a", GRIS = "#56645c", TRAIT = "#dfe5e0";
// Les polices standard du PDF n'ont pas l'espace fine utilisée par toLocaleString.
const net = texte => String(texte).replace(/[\u202f\u2009]/g, "\u00a0").replace(/[^\u0000-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2026\u0152\u0153]/g, "").trim();
const nombre = n => net(n.toLocaleString("fr-FR"));
const decimal = n => (n === null ? "-" : n.toFixed(2).replace(".", ","));
const jour = d => d.toISOString().slice(0, 10).split("-").reverse().join("/");

export function rapportPdf({ stats, synthese: s, filtres, libelleFiltres }) {
  const doc = new PDFDocument({ size: "A4", margins: { top: 50, bottom: 50, left: 50, right: 50 }, bufferPages: true, info: { Title: "Statistiques touristiques", Author: "Tourisme local" }, lang: "fr" });
  const largeur = doc.page.width - 100;
  const place = hauteur => { if (doc.y + hauteur > doc.page.height - 60) doc.addPage(); };
  const titre = texte => {
    place(70);
    doc.moveDown(1).font("Helvetica-Bold").fontSize(13).fillColor(BLEU).text(net(texte), 50).moveDown(0.4);
  };
  const barres = lignes => {
    const max = Math.max(1, ...lignes.map(l => l.valeur));
    for (const { libelle, valeur, detail } of lignes) {
      place(20);
      const y = doc.y;
      doc.font("Helvetica").fontSize(9).fillColor("#14211b").text(net(libelle), 50, y, { width: 165, height: 11, ellipsis: true });
      doc.rect(222, y + 1, Math.max(1, valeur / max * 190), 8).fill(BLEU);
      doc.fillColor("#14211b").text(nombre(valeur), 420, y, { width: 55, align: "right" });
      doc.fillColor(GRIS).text(net(detail ?? ""), 480, y, { width: 65, align: "right" });
      doc.y = y + 16;
    }
  };

  doc.rect(0, 0, doc.page.width, 92).fill(BLEU);
  doc.fillColor("#fff").font("Helvetica-Bold").fontSize(20).text("Statistiques touristiques", 50, 28);
  doc.font("Helvetica").fontSize(10).text(net(`Du ${jour(filtres.debut)} au ${jour(filtres.fin)} - ${libelleFiltres}`), 50, 56);
  doc.y = 106;
  doc.fillColor(GRIS).fontSize(8.5).text("Les visites et les notes du jeu de démonstration sont simulées et ne reflètent aucun avis réel.", 50);

  titre("Vue d'ensemble de la période");
  const cases = [["Visites", nombre(s.actuel.visites)], ["Visiteurs actifs", nombre(s.actuel.visiteurs)], ["Lieux visités", nombre(s.actuel.lieux)], ["Note moyenne", s.actuel.moyenne === null ? "-" : `${decimal(s.actuel.moyenne)} / 5`]];
  const y = doc.y, pas = largeur / 4;
  cases.forEach(([libelle, valeur], i) => {
    doc.roundedRect(50 + i * pas, y, pas - 8, 50, 5).lineWidth(0.8).stroke(TRAIT);
    doc.font("Helvetica").fontSize(8.5).fillColor(GRIS).text(libelle, 60 + i * pas, y + 9, { width: pas - 28 });
    doc.font("Helvetica-Bold").fontSize(15).fillColor("#14211b").text(valeur, 60 + i * pas, y + 24, { width: pas - 20 });
  });
  doc.y = y + 58;
  doc.font("Helvetica").fontSize(9).fillColor(GRIS).text(net(`Catalogue : ${nombre(stats.totaux.lieux)} lieux, ${nombre(stats.totaux.categories)} catégories, ${nombre(stats.totaux.visiteurs)} visiteurs et ${nombre(stats.totaux.visites)} visites enregistrées.`), 50);

  if (!s.actuel.visites) doc.moveDown().fontSize(11).text("Aucune visite pour ces filtres.");
  else {
    titre("Visites par mois");
    barres(stats.visitesParMois.map(m => ({ libelle: m.mois.split("-").reverse().join("/"), valeur: m.count })));
    titre("Répartition des notes");
    barres(s.parNote.map(n => ({ libelle: `${n.note} / 5`, valeur: n.visites, detail: `${Math.round(n.visites / s.actuel.visites * 100)} %` })));
    titre("Catégories les plus visitées");
    barres(s.parCategorie.map(c => ({ libelle: c.nom, valeur: c.visites, detail: `${decimal(c.moyenne)} / 5` })));
    titre("Villes les plus visitées");
    barres(s.parVille.slice(0, 12).map(c => ({ libelle: c.nom, valeur: c.visites, detail: `${decimal(c.moyenne)} / 5` })));
    titre("Lieux les plus populaires");
    barres(s.lieuxFrequentes.map(l => ({ libelle: `${l.nom} (${l.ville})`, valeur: l.visites, detail: `${decimal(l.moyenne)} / 5` })));
  }
  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    doc.font("Helvetica").fontSize(8).fillColor(GRIS).text(`Tourisme local - page ${i + 1} sur ${count}`, 50, doc.page.height - 34, { width: largeur, align: "center", lineBreak: false });
  }
  doc.end();
  return doc;
}
