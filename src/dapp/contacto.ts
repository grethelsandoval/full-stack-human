/**
 * Contacto de la app. El número de WhatsApp queda vacío hasta definirlo:
 * sin número, el botón no se muestra. El horario y las líneas de ayuda
 * tampoco están definidos: no se inventan.
 */
export const contacto = {
  /** Dígitos con código de país. Vacío: no hay enlace de WhatsApp. */
  whatsapp: "",
};

/** Enlace al chat con el mensaje ya escrito. null si no hay número. */
export function enlaceWhatsapp(numero: string, mensaje: string): string | null {
  const digitos = numero.replace(/\D/g, "");
  if (!digitos) return null;
  return `https://wa.me/${digitos}?text=${encodeURIComponent(mensaje)}`;
}

/** Saludo con el nombre de la persona, si ya lo tenemos. */
export function mensajeWhatsapp(nombre: string, consulta: string) {
  const quien = nombre.trim();
  const saludo = quien ? `Hola, soy ${quien}.` : "Hola.";
  return `${saludo} ${consulta}`;
}
