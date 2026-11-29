/** Liens profonds : un appui ouvre l'app Téléphone ou l'app de navigation du téléphone. */
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

export function routeHref(destination: string) {
  const q = encodeURIComponent(destination);
  if (typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent)) {
    // Plans d'Apple, itinéraire depuis la position actuelle
    return `https://maps.apple.com/?daddr=${q}&dirflg=d`;
  }
  // ouvre l'app Google Maps sur Android, le site ailleurs
  return `https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=driving`;
}

export const mailHref = (to: string, subject: string, body: string) =>
  `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
