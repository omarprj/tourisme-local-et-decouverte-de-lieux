const rad = degres => degres * Math.PI / 180;

export const situe = lieu => typeof lieu?.latitude === "number" && typeof lieu?.longitude === "number";

export function distanceKm(a, b) {
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
