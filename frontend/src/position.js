import { useState } from "react";
import { useNotifier } from "./ui.jsx";

// Position demandée seulement au clic, arrondie à environ 100 m et jamais enregistrée.
export function usePosition() {
  const notifier = useNotifier();
  const [position, setPosition] = useState(null);
  const [enCours, setEnCours] = useState(false);
  function localiser() {
    if (!navigator.geolocation) return notifier("Votre navigateur ne donne pas la position.", "erreur");
    setEnCours(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { setPosition({ latitude: coords.latitude.toFixed(3), longitude: coords.longitude.toFixed(3) }); setEnCours(false); },
      () => { notifier("Position indisponible. Autorisez la localisation dans votre navigateur.", "erreur"); setEnCours(false); },
      { timeout: 10000, maximumAge: 300000 }
    );
  }
  return { position, enCours, localiser, oublier: () => setPosition(null) };
}
