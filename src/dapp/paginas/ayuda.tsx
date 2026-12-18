import { contacto } from "../contacto";
import { useDatos } from "../datos/contexto";
import { parseRoute } from "../routes";
import Help, { type TemaAyuda } from "../screens/Help";
import type { PropsPagina } from "./navegacion";

/**
 * Respuestas alineadas con las reglas aprobadas (faltas, 24 h, 48 h,
 * Meet a los 10 minutos). Cada acceso abre la pantalla que lo resuelve.
 */
const TEMAS: readonly TemaAyuda[] = [
  {
    titulo: "Entrar a mi sesión",
    respuesta:
      "En tu sesión está el botón «Entrar a Meet». Se activa 10 minutos antes y queda abierto hasta que terminan los 45 minutos.",
    acceso: "Ver mi sesión",
    href: "#/sesiones",
    consulta: "No puedo entrar a mi sesión.",
  },
  {
    titulo: "Cambiar la fecha",
    respuesta:
      "Puedes reprogramar gratis hasta 24 horas antes. Con menos de 24 horas puedes hacerlo una vez y cuenta como tu primera falta. Si ya la usaste, no puedes reprogramar.",
    acceso: "Reprogramar",
    href: "#/calendario",
    consulta: "Quiero cambiar la fecha de mi sesión.",
  },
  {
    titulo: "Falté a mi sesión",
    respuesta:
      "La primera vez puedes reponerla sin pagar de nuevo, si eliges otro horario en 48 horas. Si pagaste por sesión y no la repones, ese pago se libera y puedes pagar una nueva. Si pagaste el módulo completo y no agendas el reemplazo en 48 horas, pierdes solo esa sesión. A la segunda falta se libera lo que quedaba retenido y el módulo queda abandonado.",
    acceso: "Reponer mi sesión",
    href: "#/calendario",
    consulta: "Falté a mi sesión y quiero reponerla.",
  },
  {
    titulo: "Mi pago",
    respuesta:
      "Queda protegido y se libera cuando confirmas la sesión. Si tu profesional ya la marcó y no respondes en 48 horas, se libera solo.",
    acceso: "Ver mis sesiones",
    href: "#/sesiones",
    consulta: "Tengo una pregunta sobre mi pago.",
  },
  {
    titulo: "Mis pruebas",
    respuesta:
      "En tu primera sesión respondes dos pruebas. Tu profesional te envía el enlace en ese momento. La devolución la recibes durante las sesiones, no en la app.",
    acceso: "Ir a mi perfil",
    href: "#/perfil",
    consulta: "Tengo una pregunta sobre mis pruebas.",
  },
  {
    titulo: "Tuve un problema en mi sesión",
    respuesta:
      "Repórtalo desde tu sesión. Tu pago queda congelado mientras lo revisamos.",
    acceso: "Reportar un problema",
    href: "#/sesiones",
    consulta: "Tuve un problema en mi sesión.",
  },
];

export default function PaginaAyuda({ navigate }: PropsPagina<"ayuda">) {
  const { cuenta } = useDatos();
  return (
    <Help
      nombre={cuenta.nombre ?? ""}
      whatsapp={contacto.whatsapp}
      temas={TEMAS}
      onIr={(href) => navigate(parseRoute(href))}
    />
  );
}
