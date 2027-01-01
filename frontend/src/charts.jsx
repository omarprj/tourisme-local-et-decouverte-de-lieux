import { useEffect, useRef, useState } from "react";

const nombre = n => n.toLocaleString("fr-FR");
const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
export const nomMois = (cle, annee = true) => `${MOIS[Number(cle.slice(5)) - 1]}${annee ? ` ${cle.slice(0, 4)}` : ""}`;

function useLargeur() {
  const ref = useRef(null);
  const [largeur, setLargeur] = useState(640);
  useEffect(() => {
    const observateur = new ResizeObserver(([e]) => setLargeur(Math.max(260, e.contentRect.width)));
    observateur.observe(ref.current);
    return () => observateur.disconnect();
  }, []);
  return [ref, largeur];
}

function pasLisible(max) {
  const brut = Math.max(1, max / 4), base = 10 ** Math.floor(Math.log10(brut));
  return [1, 2, 2.5, 5, 10].map(k => k * base).find(p => p >= brut);
}

export function Donnees({ entetes, lignes }) {
  return <details className="donnees"><summary>Voir les données</summary><div className="defilement"><table>
    <thead><tr>{entetes.map(e => <th key={e}>{e}</th>)}</tr></thead>
    <tbody>{lignes.map(l => <tr key={l[0]}>{l.map((c, i) => <td key={entetes[i]} data-titre={entetes[i]}>{c}</td>)}</tr>)}</tbody>
  </table></div></details>;
}

// Courbe mensuelle avec repère vertical et infobulle, au survol comme au clavier.
export function CourbeMois({ points, enCours }) {
  const [ref, W] = useLargeur();
  const [actif, setActif] = useState(null);
  const H = 250, g = 46, d = 16, h = 14, b = 28;
  const pas = pasLisible(Math.max(1, ...points.map(p => p.count)));
  const max = Math.ceil(Math.max(1, ...points.map(p => p.count)) / pas) * pas;
  const x = i => points.length > 1 ? g + i * (W - g - d) / (points.length - 1) : (g + W - d) / 2;
  const y = v => h + (1 - v / max) * (H - h - b);
  const ligne = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.count).toFixed(1)}`).join("");
  const saut = Math.ceil(points.length / Math.max(2, Math.floor((W - g) / 62)));
  const viser = e => {
    const px = e.clientX - ref.current.getBoundingClientRect().left;
    setActif(points.reduce((m, _, i) => Math.abs(x(i) - px) < Math.abs(x(m) - px) ? i : m, 0));
  };
  const clavier = e => {
    const sens = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (sens) { e.preventDefault(); setActif(a => Math.min(points.length - 1, Math.max(0, (a ?? -sens) + sens))); }
  };
  const vu = actif !== null && points[actif] ? actif : null;
  return <div className="graphique" ref={ref}>
    <svg width={W} height={H} role="img" tabIndex="0" aria-label={`Visites par mois : ${points.map(p => `${nomMois(p.mois)} ${p.count}`).join(", ")}`}
      onPointerMove={viser} onPointerLeave={() => setActif(null)} onKeyDown={clavier} onBlur={() => setActif(null)}>
      {Array.from({ length: Math.round(max / pas) + 1 }, (_, i) => i * pas).map(v => <g key={v}>
        <line className="grille" x1={g} x2={W - d} y1={y(v)} y2={y(v)} /><text className="axe" x={g - 8} y={y(v) + 4} textAnchor="end">{nombre(v)}</text>
      </g>)}
      {points.map((p, i) => i % saut === 0 && <text key={p.mois} className="axe" x={x(i)} y={H - 8} textAnchor="middle">{nomMois(p.mois, false)}</text>)}
      {points.length > 1 && <path className="aire" d={`${ligne}L${x(points.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z`} />}
      <path className="courbe" d={ligne} />
      {vu !== null && <line className="repere" x1={x(vu)} x2={x(vu)} y1={h} y2={H - b} />}
      {points.map((p, i) => (i === vu || i === points.length - 1) && <circle key={p.mois} className="point" cx={x(i)} cy={y(p.count)} r="5" />)}
    </svg>
    {vu !== null && <div className="infobulle" style={{ left: Math.min(W - 90, Math.max(90, x(vu))), top: Math.max(0, y(points[vu].count) - 74) }}>
      <small>{nomMois(points[vu].mois)}{enCours && vu === points.length - 1 ? " (mois incomplet)" : ""}</small><strong>{nombre(points[vu].count)} visites</strong>
    </div>}
  </div>;
}
