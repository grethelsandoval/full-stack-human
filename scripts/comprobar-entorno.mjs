// Dice qué variables faltan. No lee archivos y no imprime valores.

const SITIOS = {
  app: {
    titulo: "App",
    obligatorias: [
      "DATABASE_URL",
      "URL_PACIENTES",
      "FSH_URL_PACIENTES",
      "VITE_URL_PACIENTES",
      "FSH_PASE_CLAVE_PRIVADA",
      "FSH_FIRMA_APP_A_PACIENTES",
      "FSH_FIRMA_PACIENTES_A_APP",
      "FSH_CLAVE_TRABAJOS",
      "PAGOS_AVISO_CLAVE",
      "VITE_POLLAR_PUBLISHABLE_KEY",
      "POLLAR_SECRET_KEY",
      "TRUSTLESS_WORK_API_KEY",
      "STELLAR_RED",
      "VITE_STELLAR_RED",
      "FSH_STELLAR_CLAVE_PLATAFORMA",
      "FSH_STELLAR_CLAVE_RESOLUTOR",
      "FSH_USDC_EMISOR",
      "VITE_USDC_EMISOR",
      "FSH_USDC_EMISOR_CLAVE",
      "VITE_SERVIDOR",
    ],
    // En un sitio publicado no activan el correo ni los archivos simulados.
    vaciasEnPublicado: ["ARCHIVOS_SIMULADOS", "PAGOS_SIMULADOS"],
  },
  pacientes: {
    titulo: "Pacientes",
    obligatorias: [
      "DATABASE_URL",
      "VITE_SUPABASE_URL",
      "VITE_SUPABASE_ANON_KEY",
      "VITE_URL_APP",
      "FSH_URL_APP",
      "FSH_APP_ORIGEN",
      "FSH_PASE_CLAVE_PUBLICA",
      "FSH_FIRMA_APP_A_PACIENTES",
      "FSH_FIRMA_PACIENTES_A_APP",
      "FSH_CLAVE_TRABAJOS",
    ],
    vaciasEnPublicado: [],
  },
};

function definida(nombre) {
  const valor = process.env[nombre];
  return typeof valor === "string" && valor.trim() !== "";
}

function revisar(sitio) {
  const faltan = sitio.obligatorias.filter((nombre) => !definida(nombre));
  const sobran = sitio.vaciasEnPublicado.filter((nombre) => definida(nombre));
  const lineas = [`${sitio.titulo}`];
  if (faltan.length === 0) {
    lineas.push("No falta ninguna variable obligatoria.");
  } else {
    lineas.push("Faltan estas variables:");
    for (const nombre of faltan) lineas.push(nombre);
  }
  if (sobran.length > 0) {
    lineas.push(
      "En un sitio publicado estas no deben tener valor:",
    );
    for (const nombre of sobran) lineas.push(nombre);
  }
  return { texto: lineas.join("\n"), mal: faltan.length > 0 || sobran.length > 0 };
}

const pedido = process.argv[2];
const elegidos =
  pedido === undefined
    ? Object.values(SITIOS)
    : SITIOS[pedido]
      ? [SITIOS[pedido]]
      : null;

if (!elegidos) {
  console.error("Usa: node scripts/comprobar-entorno.mjs [app|pacientes]");
  process.exit(2);
}

const informes = elegidos.map(revisar);
console.log(informes.map((informe) => informe.texto).join("\n\n"));
process.exit(informes.some((informe) => informe.mal) ? 1 : 0);
