/**
 * El modo servidor se enciende aparte de la demo. Sin `VITE_SERVIDOR=si`
 * la app sigue en el modo local de hoy.
 */
export function hayServidor(): boolean {
  return import.meta.env.VITE_SERVIDOR === "si";
}
