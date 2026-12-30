import { useEffect, useRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import L from "leaflet";
import { apparence } from "./categories.jsx";

const MAROC = [[29.6, -11], [36, -2.5]];
const echapper = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const pictos = new Map();
function picto(categorie, etat) {
  const cle = `${categorie}|${etat}`;
  if (!pictos.has(cle)) {
    const { Icone, couleur } = apparence(categorie);
    pictos.set(cle, L.divIcon({
      className: "", iconSize: [30, 30], iconAnchor: [15, 15],
      html: `<span class="epingle ${etat ?? ""}" style="--teinte:${couleur}">${renderToStaticMarkup(<Icone size={15} />)}</span>`
    }));
  }
  return pictos.get(cle);
}

// lieux : [{ _id, nom, ville, categorie, latitude, longitude, etat }] ; liens : [[lieuA, lieuB]]
export default function Carte({ lieux, liens = [], onChoisir, hauteur = 560, cadrage, centre }) {
  const boite = useRef(null), carte = useRef(null), couche = useRef(null), choisir = useRef(onChoisir);
  choisir.current = onChoisir;
  useEffect(() => {
    const c = L.map(boite.current, { scrollWheelZoom: true, zoomSnap: 0.5 }).fitBounds(MAROC);
    c.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '&copy; contributeurs <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(c);
    carte.current = c;
    couche.current = L.layerGroup().addTo(c);
    const observateur = new ResizeObserver(() => c.invalidateSize());
    observateur.observe(boite.current);
    return () => { observateur.disconnect(); c.remove(); };
  }, []);
  useEffect(() => {
    const dessiner = () => {
      couche.current.clearLayers();
      // Vue d'ensemble : une bulle par ville. En zoomant, chaque lieu apparaît.
      if (carte.current.getZoom() < 9 && new Set(lieux.map(l => l.ville)).size > 1) {
        for (const ville of new Set(lieux.map(l => l.ville))) {
          const groupe = lieux.filter(l => l.ville === ville);
          const moyenne = cle => groupe.map(l => l[cle]).sort((a, b) => a - b)[Math.floor(groupe.length / 2)];
          L.marker([moyenne("latitude"), moyenne("longitude")], {
            alt: `${ville} : ${groupe.length} lieux`, title: ville,
            icon: L.divIcon({ className: "", iconSize: [44, 44], html: `<span class="bulle"><b>${groupe.length}</b><i>${echapper(ville)}</i></span>` })
          }).on("click", () => carte.current.fitBounds(groupe.map(l => [l.latitude, l.longitude]), { padding: [40, 40], maxZoom: 14 }).setZoom(Math.max(10, carte.current.getZoom()))).addTo(couche.current);
        }
        return;
      }
      for (const [a, b] of liens) L.polyline([[a.latitude, a.longitude], [b.latitude, b.longitude]], { className: "lien-carte", weight: 3 }).addTo(couche.current);
      for (const l of lieux) {
        L.marker([l.latitude, l.longitude], { icon: picto(l.categorie, l.etat), title: l.nom, alt: l.nom, riseOnHover: true, zIndexOffset: l.etat ? 500 : 0 })
          .bindTooltip(`<strong>${echapper(l.nom)}</strong><br>${echapper(l.categorie)} · ${echapper(l.ville)}`, { direction: "top", offset: [0, -14] })
          .on("click", () => choisir.current?.(l)).addTo(couche.current);
      }
    };
    dessiner();
    const c = carte.current;
    c.on("zoomend", dessiner);
    return () => c.off("zoomend", dessiner);
  }, [lieux, liens]);
  useEffect(() => {
    if (!cadrage || !lieux.length) return;
    if (cadrage === "maroc") carte.current.fitBounds(MAROC);
    else carte.current.fitBounds(lieux.map(l => [l.latitude, l.longitude]), { padding: [50, 50], maxZoom: 14 });
  }, [cadrage]);
  useEffect(() => {
    if (centre) carte.current.setView([centre.latitude, centre.longitude], 15);
  }, [centre?._id]);
  return <div className="carte" ref={boite} style={{ height: hauteur }} role="region" aria-label="Carte des lieux" />;
}
