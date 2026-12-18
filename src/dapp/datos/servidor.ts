/**
 * Los datos de la app cuando hay servidor. Misma interfaz que el modo local:
 * se elige una sola vez, al iniciar, y no se mezclan. Lo del modo de prueba
 * no se lee ni se sube.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PreferenciasCorreo } from "../../dominio/avisos";
import type { Moneda, Monto } from "../../dominio/pagos";
import { crearClienteCheck, type CheckGuardado } from "../../cliente/check";
import { crearHttp } from "../../cliente/http";
import { hayServidor } from "../../cliente/modo";
import * as sesion from "../../cliente/sesion";
import type { Cuenta, Sesion as SesionPanel } from "../../panel/Marco";
import { crearPedir } from "../../panel/usarDatos";
import type { Booking } from "../bookings";
import {
  fijarCatalogoServidor,
  type Layer,
  type ModuleIcon,
  type TrainingModule,
} from "../catalog";
import {
  QUESTIONS,
  type CheckResult,
  CheckUnavailableError,
} from "../humanStackCheck";
import type { AvisoRecibido, DatosAvisos } from "./avisos";
import { armarCatalogo, type DatosCatalogo } from "./catalogo";
import type { CertificadoEmitido, DatosCertificados } from "./certificados";
import type { AvanceCheck, DatosCheck } from "./check";
import type { Datos, OtroRol } from "./contexto";
import {
  VERSION_TERMINOS,
  type DatosCuenta,
  type PrimerAcceso,
} from "./cuenta";
import type { CopiaDeDatos, DatosPerfil } from "./perfil";
import {
  anotarHoraServidor,
  precargarHorarios,
  reservasDe,
  useOperacionesServidor,
  type PagoApi,
  type SesionApi,
} from "./servidor-sesiones";

interface Yo {
  rol: SesionPanel["rol"];
  correo: string;
  nombre: string | null;
  profesion: string | null;
  edad: number | null;
  primerAccesoPendiente: boolean;
  terminosVersion: string | null;
}

interface ModuloApi {
  id: string;
  nombre: string;
  sesiones: number;
  minutos: number;
  capa: Layer;
  descripcion: string;
  pautas: string;
  profesional: {
    nombre: string | null;
    foto: string | null;
    biografia: string | null;
    idiomas: string[] | null;
  };
}

interface CertificadoApi {
  id: string;
  moduloId: string;
  nombre: string;
  emitidoEn: string;
  anulado: boolean;
  enlace: string | null;
}

interface AvisoApi {
  id: string;
  aviso: AvisoRecibido["aviso"];
  creadoEn: string;
  leido: boolean;
}

interface Carga {
  cuentaId: string;
  yo: Yo;
  modulos: TrainingModule[];
  precios: Monto[];
  certificados: CertificadoEmitido[];
  avisos: AvisoRecibido[];
  preferencias: PreferenciasCorreo;
  check: CheckResult | null;
  borrador: AvanceCheck | null;
  sesiones: Booking[];
  checkDisponible: boolean;
}

type Http = ReturnType<typeof crearHttp>;

const ICONO: Record<Layer, ModuleIcon> = {
  runtime: "meta",
  api: "equipo",
  merge: "equipo",
  firewall: "firewall",
  fork: "firewall",
};

const CLAVE_BORRADOR = "fsh-servidor:borrador-check";
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

function mensaje(error: unknown) {
  return error instanceof Error && error.message
    ? error.message
    : "No pudimos cargar los datos. Inténtalo otra vez.";
}

function iniciales(nombre: string) {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  const letras = partes.slice(0, 2).map((parte) => parte.charAt(0).toUpperCase());
  return letras.join("") || "—";
}

function aModulo(fila: ModuloApi): TrainingModule {
  const nombre = fila.profesional.nombre?.trim() || "Tu profesional";
  return {
    id: fila.id,
    skill: fila.nombre,
    layer: fila.capa,
    definition: fila.descripcion,
    summary: fila.descripcion,
    icon: ICONO[fila.capa] ?? "meta",
    sessions: fila.sesiones,
    sessionMinutes: fila.minutos,
    guidelines: fila.pautas || undefined,
    psychologist: {
      name: nombre,
      initials: iniciales(nombre),
      role: "Profesional en psicología",
      photo: fila.profesional.foto ?? undefined,
      bio: fila.profesional.biografia ?? undefined,
      languages: fila.profesional.idiomas ?? [],
    },
  };
}

function aCertificado(fila: CertificadoApi): CertificadoEmitido {
  return {
    moduloId: fila.moduloId,
    id: fila.id,
    nombre: fila.nombre,
    emitidoEn: fila.emitidoEn,
    anulado: fila.anulado,
    enlace: fila.enlace
      ? new URL(fila.enlace, window.location.origin).href
      : null,
  };
}

function revivir(valor: unknown): unknown {
  if (typeof valor === "string" && ISO.test(valor)) return new Date(valor);
  if (Array.isArray(valor)) return valor.map(revivir);
  if (valor && typeof valor === "object") {
    return Object.fromEntries(
      Object.entries(valor).map(([clave, item]) => [clave, revivir(item)]),
    );
  }
  return valor;
}

function aAviso(fila: AvisoApi): AvisoRecibido {
  return {
    id: fila.id,
    aviso: revivir(fila.aviso) as AvisoRecibido["aviso"],
    creadoEn: new Date(fila.creadoEn).toISOString(),
    leido: fila.leido,
  };
}

function faltaTerminos(yo: Yo) {
  return yo.primerAccesoPendiente || yo.terminosVersion !== VERSION_TERMINOS;
}

function resultadoDe(guardado: CheckGuardado, cuenta: string): CheckResult {
  return {
    wallet: cuenta,
    version: guardado.version,
    responses: QUESTIONS.map((pregunta, i) => ({
      question_id: pregunta.id,
      dimension: pregunta.dimension,
      response_value: guardado.respuestas[i],
      timestamp: guardado.completado_en,
    })),
    scores: guardado.resultado,
    completedAt: guardado.completado_en,
  };
}

function leerBorrador(cuenta: string): AvanceCheck | null {
  try {
    const texto = localStorage.getItem(`${CLAVE_BORRADOR}:${cuenta}`);
    const leido: unknown = texto ? JSON.parse(texto) : null;
    if (
      typeof leido === "object" &&
      leido !== null &&
      Array.isArray((leido as AvanceCheck).responses)
    ) {
      return leido as AvanceCheck;
    }
  } catch {
    // Sin almacenamiento: el check sigue, sin el avance.
  }
  return null;
}

function guardarBorradorLocal(cuenta: string, avance: AvanceCheck | null) {
  const clave = `${CLAVE_BORRADOR}:${cuenta}`;
  try {
    if (!avance) localStorage.removeItem(clave);
    else localStorage.setItem(clave, JSON.stringify(avance));
  } catch {
    // Si el navegador no deja guardar, el avance dura esta visita.
  }
}

function clienteDeCheck(http: Http, cuenta: string) {
  const url = import.meta.env.VITE_URL_PACIENTES as string | undefined;
  if (!url) return null;
  return crearClienteCheck({
    urlPacientes: url,
    cuenta,
    pedirPase: () => http.pedir<{ pase: string }>("POST", "/api/pase-check"),
  });
}

async function leerCheck(http: Http, cuenta: string) {
  const borrador = leerBorrador(cuenta);
  const cliente = clienteDeCheck(http, cuenta);
  if (!cliente) return { check: null, borrador, checkDisponible: false };
  try {
    const pendiente = await cliente.enviarPendiente();
    if (pendiente?.estado === "guardado") {
      guardarBorradorLocal(cuenta, null);
      return {
        check: resultadoDe(pendiente.check, cuenta),
        borrador: null,
        checkDisponible: true,
      };
    }
    const leido = await cliente.leer();
    if (leido.estado !== "ok") {
      return { check: null, borrador, checkDisponible: false };
    }
    return {
      check: leido.check ? resultadoDe(leido.check, cuenta) : null,
      borrador,
      checkDisponible: true,
    };
  } catch {
    return { check: null, borrador, checkDisponible: false };
  }
}

async function leerPrecios(http: Http, moduloId: string): Promise<Monto[]> {
  try {
    const lista = await http.pedir<{
      opciones: { moneda: Moneda; precioPorSesion: number }[];
    }>("GET", `/api/precios?modulo=${encodeURIComponent(moduloId)}`);
    return lista.opciones.map((opcion) => ({
      centavos: opcion.precioPorSesion,
      moneda: opcion.moneda,
    }));
  } catch {
    return [];
  }
}

async function leerCuenta(
  http: Http,
  cuentaId: string,
): Promise<Carga | OtroRol> {
  const yo = await http.pedir<Yo>("GET", "/api/yo");
  // El resto es solo para builders: con otro rol, todo respondería 403.
  if (yo.rol !== "builder") return { rol: yo.rol, correo: yo.correo };
  const [modulosApi, certificadosApi, avisosBody, preferencias, sesionesBody, pagosBody, check] =
    await Promise.all([
      http.pedir<ModuloApi[]>("GET", "/api/catalogo"),
      http.pedir<CertificadoApi[]>("GET", "/api/certificados"),
      http.pedir<{ avisos: AvisoApi[] }>("GET", "/api/avisos"),
      http.pedir<PreferenciasCorreo>("GET", "/api/avisos/preferencias"),
      http.pedir<{ sesiones: SesionApi[] }>("GET", "/api/mis-sesiones"),
      http
        .pedir<{ pagos: PagoApi[] }>("GET", "/api/pagos")
        .catch(() => ({ pagos: [] as PagoApi[] })),
      leerCheck(http, cuentaId),
    ]);
  const modulos = modulosApi.map(aModulo);
  const precios = modulos[0] ? await leerPrecios(http, modulos[0].id) : [];
  await precargarHorarios(http, modulos.map((modulo) => modulo.id));
  return {
    cuentaId,
    yo,
    modulos,
    precios,
    certificados: certificadosApi.map(aCertificado),
    avisos: avisosBody.avisos.map(aAviso),
    preferencias,
    sesiones: reservasDe(cuentaId, sesionesBody.sesiones, pagosBody.pagos),
    ...check,
  };
}

interface CopiaApi {
  generadaEn: string;
  cuenta: {
    nombre: string | null;
    correo: string;
    profesion: string | null;
    edad: number | null;
  };
  inscripciones?: { id: string; modulo: string }[];
  sesiones: {
    inscripcionId?: string;
    numero: number;
    iniciaEn: string;
    estado: string;
  }[];
  certificados: { habilidad: string; nombre: string; emitidoEn: string }[];
  pruebas?: { explicacion?: string };
}

function textoFecha(valor: string) {
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime()) ? valor : fecha.toISOString();
}

/** La copia del servidor, en la misma forma que lee la pantalla. */
function copiaDe(cuerpo: CopiaApi): CopiaDeDatos {
  const modulos = new Map(
    (cuerpo.inscripciones ?? []).map((item) => [item.id, item.modulo]),
  );
  return {
    generadoEn: textoFecha(cuerpo.generadaEn),
    cuenta: {
      nombre: cuerpo.cuenta.nombre ?? "",
      correo: cuerpo.cuenta.correo,
      profesion: cuerpo.cuenta.profesion ?? "",
      edad: cuerpo.cuenta.edad,
    },
    sesiones: cuerpo.sesiones.map((sesion) => ({
      modulo:
        (sesion.inscripcionId && modulos.get(sesion.inscripcionId)) || "",
      sesion: sesion.numero,
      fecha: textoFecha(sesion.iniciaEn),
      estado: sesion.estado,
    })),
    certificados: cuerpo.certificados.map((certificado) => ({
      modulo: certificado.habilidad,
      nombre: certificado.nombre,
      fecha: textoFecha(certificado.emitidoEn),
    })),
    aparte:
      cuerpo.pruebas?.explicacion ??
      "Tu Human Stack Check y tus pruebas se guardan aparte, en un sitio privado.",
  };
}

/** La app contra el servidor. Vacía hasta que hay una cuenta, y se borra al salir. */
export function useDatosServidor(): Datos {
  const [auth, setAuth] = useState<sesion.CuentaAuth | null | undefined>(
    undefined,
  );
  const [carga, setCarga] = useState<Carga | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [otroRol, setOtroRol] = useState<OtroRol | null>(null);
  const [vez, setVez] = useState(0);
  const [pospuesto, setPospuesto] = useState(false);
  const [cerroSesion, setCerroSesion] = useState(false);
  const [checkFallo, setCheckFallo] = useState(false);
  const [pedidos, setPedidos] = useState<string[]>([]);
  const http = useMemo(
    () =>
      crearHttp({
        fetch: async (input, init) => {
          const respuesta = await globalThis.fetch(input, init);
          anotarHoraServidor(respuesta.headers.get("x-ahora"));
          return respuesta;
        },
        token: sesion.token,
        alCerrarSesion: sesion.salir,
      }),
    [],
  );
  const tieneDatos = useRef(false);
  useEffect(() => {
    return () => fijarCatalogoServidor(null);
  }, []);

  const ultima = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    return sesion.observar((cuenta) => {
      // Pollar repite la misma cuenta al renovar el token o al volver a la
      // pestaña: solo un cambio de cuenta borra lo cargado. El nombre puede
      // llegar un instante después, cuando el perfil ya está en memoria.
      const id = cuenta?.id ?? null;
      if (ultima.current === id) {
        setAuth((actual) =>
          actual?.correo === cuenta?.correo && actual?.nombre === cuenta?.nombre
            ? actual
            : cuenta,
        );
        return;
      }
      ultima.current = id;
      setAuth(cuenta);
      setError(null);
      setOtroRol(null);
      setPospuesto(false);
      setCheckFallo(false);
      setPedidos([]);
      setCarga((actual) => {
        if (actual && actual.cuentaId === cuenta?.id) return actual;
        tieneDatos.current = false;
        return null;
      });
    });
  }, []);

  useEffect(() => {
    if (!auth) return;
    let vivo = true;
    const id = auth.id;
    void leerCuenta(http, id).then(
      (datos) => {
        if (!vivo) return;
        setError(null);
        if ("rol" in datos) {
          tieneDatos.current = false;
          setCarga(null);
          setOtroRol(datos);
          return;
        }
        tieneDatos.current = true;
        setOtroRol(null);
        setCarga(datos);
      },
      (causa: unknown) => {
        // Un refresco al volver a la pestaña no tapa lo que ya se ve.
        if (!vivo || tieneDatos.current) return;
        setError(mensaje(causa));
      },
    );
    return () => {
      vivo = false;
    };
  }, [auth, http, vez]);

  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === "hidden") return;
      setVez((valor) => valor + 1);
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, []);

  const vigente = carga?.cuentaId === auth?.id ? carga : null;
  fijarCatalogoServidor(vigente?.modulos ?? null);
  const yo = vigente?.yo ?? null;
  const conTerminos = yo !== null && !faltaTerminos(yo);
  const cargando = auth === undefined || (auth !== null && !vigente && !error && !otroRol);

  const actualizar = useCallback((yoNuevo: Yo) => {
    setCarga((actual) => (actual ? { ...actual, yo: yoNuevo } : actual));
  }, []);

  const cuenta: DatosCuenta = {
    autenticada: auth !== null && auth !== undefined,
    nombre: conTerminos ? yo.nombre : null,
    nombreSugerido: yo?.nombre || auth?.nombre || "",
    cerroSesion,
    primerAcceso: null,
    async entrar() {
      setCerroSesion(false);
      await sesion.entrar();
    },
    async salir() {
      await sesion.salir();
      setCerroSesion(true);
    },
    async completarPrimerAcceso(datos: PrimerAcceso) {
      actualizar(await http.pedir<Yo>("POST", "/api/yo/primer-acceso", datos));
    },
  };

  const check: DatosCheck = {
    cuenta: auth?.id ?? "",
    resultado: vigente?.check ?? null,
    pospuesto,
    disponible: (vigente?.checkDisponible ?? false) && !checkFallo,
    borrador: vigente?.borrador ?? null,
    async posponer() {
      setPospuesto(true);
    },
    async guardar(resultado) {
      const id = auth?.id;
      if (!id) throw new CheckUnavailableError();
      const cliente = clienteDeCheck(http, id);
      if (!cliente) {
        setCheckFallo(true);
        throw new CheckUnavailableError();
      }
      const envio = await cliente.enviar(
        resultado.responses.map((respuesta) => respuesta.response_value),
      );
      if (envio.estado !== "guardado") {
        setCheckFallo(true);
        throw new CheckUnavailableError();
      }
      guardarBorradorLocal(id, null);
      const guardado = resultadoDe(envio.check, id);
      setCarga((actual) =>
        actual ? { ...actual, check: guardado, borrador: null } : actual,
      );
    },
    async guardarBorrador(avance) {
      if (!auth) return;
      guardarBorradorLocal(auth.id, avance);
      setCarga((actual) => (actual ? { ...actual, borrador: avance } : actual));
    },
    async descartarBorrador() {
      if (!auth) return;
      guardarBorradorLocal(auth.id, null);
      setCarga((actual) => (actual ? { ...actual, borrador: null } : actual));
    },
  };

  const catalogo: DatosCatalogo = armarCatalogo({
    versiones: (vigente?.modulos ?? []).map((modulo) => ({
      ...modulo,
      numero: 1,
      estado: "publicada" as const,
    })),
    reservas: vigente?.sesiones ?? [],
    precios: vigente?.precios ?? [],
    pedidos,
    async avisame(id) {
      setPedidos((actuales) =>
        actuales.includes(id) ? actuales : [...actuales, id],
      );
    },
  });

  const certificados: DatosCertificados = {
    emitidos: vigente?.certificados ?? [],
    async emitir(moduleId) {
      const actuales = vigente?.certificados ?? [];
      if (actuales.some((item) => item.moduloId === moduleId)) return;
      const creado = await http.pedir<CertificadoApi>(
        "POST",
        "/api/certificados",
        { moduloId: moduleId },
      );
      setCarga((actual) =>
        actual
          ? { ...actual, certificados: [...actual.certificados, aCertificado(creado)] }
          : actual,
      );
    },
  };

  const perfil: DatosPerfil = {
    nombre: yo?.nombre ?? "",
    correo: yo?.correo ?? auth?.correo ?? "",
    saldo: null,
    sobreTi: { profesion: yo?.profesion ?? "", edad: yo?.edad ?? null },
    pruebas: { bessi: { estado: "pendiente" }, bigFive: { estado: "pendiente" } },
    async cambiarNombre(nombre) {
      const actual = yo;
      if (!actual) throw new Error("Primero entra con Google.");
      actualizar(
        await http.pedir<Yo>("PUT", "/api/yo", {
          nombre,
          profesion: actual.profesion,
          edad: actual.edad,
        }),
      );
    },
    async guardarSobreTi(sobreTi) {
      const actual = yo;
      if (!actual?.nombre) throw new Error("Primero entra con Google.");
      actualizar(
        await http.pedir<Yo>("PUT", "/api/yo", {
          nombre: actual.nombre,
          profesion: sobreTi.profesion.trim() || null,
          edad: sobreTi.edad,
        }),
      );
    },
    async descargar() {
      return copiaDe(await http.pedir<CopiaApi>("GET", "/api/yo/copia"));
    },
    async borrarCuenta() {
      await http.pedir("POST", "/api/yo/borrar");
      await sesion.salir();
      setCerroSesion(true);
    },
  };

  const lista = vigente?.avisos ?? [];
  const avisos: DatosAvisos = {
    lista,
    sinLeer: lista.filter((aviso) => !aviso.leido).length,
    correo: yo?.correo ?? "",
    preferencias: vigente?.preferencias ?? {},
    async marcarLeido(id) {
      await http.pedir("POST", "/api/avisos/leidos", { ids: [id] });
      setCarga((actual) =>
        actual
          ? {
              ...actual,
              avisos: actual.avisos.map((aviso) =>
                aviso.id === id ? { ...aviso, leido: true } : aviso,
              ),
            }
          : actual,
      );
    },
    async marcarTodos() {
      await http.pedir("POST", "/api/avisos/leidos", { todos: true });
      setCarga((actual) =>
        actual
          ? {
              ...actual,
              avisos: actual.avisos.map((aviso) => ({ ...aviso, leido: true })),
            }
          : actual,
      );
    },
    async guardarPreferencias(preferencias) {
      const guardadas = await http.pedir<PreferenciasCorreo>(
        "PUT",
        "/api/avisos/preferencias",
        preferencias,
      );
      setCarga((actual) => (actual ? { ...actual, preferencias: guardadas } : actual));
    },
  };

  return {
    cuenta,
    check,
    catalogo,
    ...useOperacionesServidor({
      http,
      cuenta: auth?.id ?? "",
      reservas: vigente?.sesiones ?? [],
      precios: vigente?.precios ?? [],
      recargar: () => setVez((valor) => valor + 1),
    }),
    certificados,
    perfil,
    avisos,
    cargando,
    error,
    otroRol,
    reintentar: () => {
      setError(null);
      setVez((valor) => valor + 1);
    },
  };
}

function useCuentaViva(): Cuenta {
  const [auth, setAuth] = useState<sesion.CuentaAuth | null | undefined>(
    undefined,
  );
  const [yo, setYo] = useState<Yo | null>(null);
  const hay = hayServidor();
  const pedir = useMemo(
    () =>
      crearPedir(async (solicitud) => {
        const token = await sesion.token();
        const headers = new Headers(solicitud.headers);
        if (token) headers.set("authorization", `Bearer ${token}`);
        const respuesta = await fetch(new Request(solicitud, { headers }));
        if (respuesta.status === 401) await sesion.salir();
        return respuesta;
      }),
    [],
  );

  const ultima = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!hay) return;
    return sesion.observar((cuenta) => {
      const id = cuenta?.id ?? null;
      if (ultima.current === id) {
        setAuth((actual) =>
          actual?.correo === cuenta?.correo && actual?.nombre === cuenta?.nombre
            ? actual
            : cuenta,
        );
        return;
      }
      ultima.current = id;
      setAuth(cuenta);
      setYo(null);
    });
  }, [hay]);

  useEffect(() => {
    if (!hay || !auth) return;
    let vivo = true;
    void pedir<Yo>("/api/yo").then(
      (datos) => {
        if (vivo) setYo(datos);
      },
      () => {
        if (vivo) setYo(null);
      },
    );
    return () => {
      vivo = false;
    };
  }, [auth, hay, pedir]);

  const panel: SesionPanel | null | undefined =
    auth === undefined
      ? undefined
      : auth === null
        ? null
        : yo
          ? { correo: yo.correo, rol: yo.rol }
          : undefined;

  return {
    sesion: hay ? panel : null,
    pedir,
    ingresar: () => {
      void sesion.entrar();
    },
    salir: () => {
      void sesion.salir();
    },
  };
}

/**
 * La sesión de los paneles. Si el panel ya trae una, se usa esa. Si hay
 * servidor y no trae ninguna, es la misma de Pollar que la app.
 */
export function useCuentaDePanel(forzada?: Cuenta): Cuenta | undefined {
  const viva = useCuentaViva();
  if (forzada) return forzada;
  if (!hayServidor()) return undefined;
  return viva;
}
