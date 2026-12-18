/**
 * Servicios externos. Cada uno tiene una versión simulada en memoria que no
 * cobra, no envía y no sube nada.
 */

export type EstadoOperacion = "pendiente" | "hecha" | "rechazada";

export interface Operacion {
  /** Identificador de la operación en el proveedor. */
  id: string;
  estado: EstadoOperacion;
  /**
   * Transacción que debe firmar el navegador. Solo cuando la operación queda
   * `pendiente`.
   */
  firmar?: { xdr: string; red: "testnet" };
}

interface Importe {
  /**
   * Clave de idempotencia: repetirla devuelve la misma operación, sin mover
   * dinero otra vez.
   */
  clave: string;
  /** Entero, en centavos. */
  monto: number;
  moneda: string;
  /** Billetera del builder. */
  pagador?: string;
  /** Billetera de la profesional. */
  destino?: string;
  /** Comisión de la plataforma, en porcentaje. */
  comisionPct?: number;
}

export interface Pasarela {
  cobrar(datos: Importe): Promise<Operacion>;
  /**
   * Estado de una operación por su clave, o `null` si nunca llegó. `cobroId` es
   * el id ya guardado en la base: otra instancia del servidor no recuerda la clave.
   */
  consultar(clave: string, cobroId?: string | null): Promise<Operacion | null>;
  /** Entrega a la profesional dinero de un cobro protegido. */
  liberar(
    datos: Importe & { cobroId: string; profesionalId: string },
  ): Promise<Operacion>;
  /** Devuelve al builder dinero de un cobro protegido. */
  devolver(datos: Importe & { cobroId: string }): Promise<Operacion>;
}

export interface Mensaje {
  /** Clave de idempotencia: el mismo aviso no se envía dos veces. */
  clave: string;
  para: string;
  asunto: string;
  texto: string;
}

export interface Correo {
  enviar(mensaje: Mensaje): Promise<void>;
  /**
   * `true` si no hay proveedor de correo (P10): no se llama a `enviar` y el
   * aviso queda solo en la app.
   */
  readonly sinProveedor?: boolean;
}

export interface Archivo {
  ruta: string;
  contenido: Uint8Array;
  /** Tipo MIME ya comprobado. */
  tipo: string;
}

export interface Archivos {
  /** Guarda o reemplaza el archivo de esa ruta. */
  guardar(archivo: Archivo): Promise<void>;
  enlace(ruta: string): Promise<string>;
}

// ---------- Versiones simuladas ----------

type TipoOperacion = "cobrar" | "liberar" | "devolver";

/**
 * Lo que hará la pasarela simulada en la próxima operación nueva:
 * - `corte_antes`: falla y la operación nunca llegó.
 * - `corte_despues`: la operación se hizo, pero la respuesta se perdió.
 */
export type Respuesta = EstadoOperacion | "corte_antes" | "corte_despues";

export interface OperacionSimulada extends Operacion, Importe {
  tipo: TipoOperacion;
  cobroId?: string;
  profesionalId?: string;
}

export interface PasarelaSimulada extends Pasarela {
  /** Operaciones que movieron o intentaron mover dinero, en orden. */
  readonly operaciones: readonly OperacionSimulada[];
  /** Respuestas para las próximas operaciones nuevas. Sin nada, salen bien. */
  programar(...respuestas: Respuesta[]): void;
  /** Termina una operación que quedó pendiente. */
  resolver(clave: string, estado: "hecha" | "rechazada"): void;
}

export function pasarelaSimulada(): PasarelaSimulada {
  const operaciones: OperacionSimulada[] = [];
  const programadas: Respuesta[] = [];
  const buscar = (clave: string) => operaciones.find((o) => o.clave === clave);
  const publica = ({ id, estado, firmar }: Operacion): Operacion =>
    firmar ? { id, estado, firmar } : { id, estado };

  async function operar(
    datos: Omit<OperacionSimulada, "id" | "estado">,
  ): Promise<Operacion> {
    if (!Number.isSafeInteger(datos.monto) || datos.monto <= 0) {
      throw new Error("El monto debe ser un entero positivo en centavos.");
    }
    const previa = buscar(datos.clave);
    if (previa) {
      const igual = (
        [
          "tipo",
          "monto",
          "moneda",
          "cobroId",
          "profesionalId",
          "pagador",
          "destino",
          "comisionPct",
        ] as const
      ).every((campo) => previa[campo] === datos[campo]);
      if (!igual) throw new Error("La clave ya se usó en otra operación.");
      return publica(previa);
    }
    const respuesta = programadas.shift() ?? "hecha";
    if (respuesta === "corte_antes") throw new Error("Pasarela sin conexión.");
    const operacion: OperacionSimulada = {
      ...datos,
      id: `sim_${datos.clave}`,
      estado: respuesta === "corte_despues" ? "hecha" : respuesta,
    };
    if (operacion.estado === "pendiente") {
      operacion.firmar = { xdr: `simulada:${datos.clave}`, red: "testnet" };
    }
    operaciones.push(operacion);
    if (respuesta === "corte_despues") {
      throw new Error("Se perdió la respuesta de la pasarela.");
    }
    return publica(operacion);
  }

  return {
    operaciones,
    cobrar: (datos) => operar({ tipo: "cobrar", ...datos }),
    liberar: (datos) => operar({ tipo: "liberar", ...datos }),
    devolver: (datos) => operar({ tipo: "devolver", ...datos }),
    async consultar(clave) {
      const operacion = buscar(clave);
      return operacion ? publica(operacion) : null;
    },
    programar: (...respuestas) => void programadas.push(...respuestas),
    resolver(clave, estado) {
      const operacion = buscar(clave);
      if (operacion?.estado !== "pendiente") {
        throw new Error("No hay una operación pendiente con esa clave.");
      }
      operacion.estado = estado;
      delete operacion.firmar;
    },
  };
}

/**
 * Para un sitio publicado sin proveedor de pagos: rechaza todo, así nadie cree
 * que pagó de verdad.
 */
export function pasarelaApagada(): Pasarela {
  const rechazar = async (): Promise<never> => {
    throw new Error("No hay proveedor de pagos configurado.");
  };
  return {
    cobrar: rechazar,
    consultar: rechazar,
    liberar: rechazar,
    devolver: rechazar,
  };
}

export interface CorreoSimulado extends Correo {
  readonly enviados: readonly Mensaje[];
  /** Hace fallar los próximos `veces` envíos. */
  fallar(veces: number): void;
}

export function correoSimulado(): CorreoSimulado {
  const enviados: Mensaje[] = [];
  let fallos = 0;
  return {
    enviados,
    async enviar(mensaje) {
      if (fallos > 0) {
        fallos--;
        throw new Error("Correo sin conexión.");
      }
      if (!enviados.some((m) => m.clave === mensaje.clave)) {
        enviados.push(mensaje);
      }
    },
    fallar: (veces) => void (fallos = veces),
  };
}

/** Sin proveedor de correo: nada sale. `enviar` falla si alguien lo llama. */
export function correoApagado(): Correo {
  return {
    sinProveedor: true,
    async enviar() {
      throw new Error("No hay proveedor de correo configurado.");
    },
  };
}

export interface ArchivosSimulados extends Archivos {
  readonly guardados: ReadonlyMap<string, Archivo>;
}

export function archivosSimulados(): ArchivosSimulados {
  const guardados = new Map<string, Archivo>();
  return {
    guardados,
    async guardar(archivo) {
      guardados.set(archivo.ruta, archivo);
    },
    async enlace(ruta) {
      if (!guardados.has(ruta)) throw new Error("El archivo no existe.");
      return `https://archivos.ejemplo.com/${ruta}`;
    },
  };
}

/** El almacenamiento simulado no está: no hay que decir que la foto se guardó. */
export class ArchivosNoDisponibles extends Error {
  constructor() {
    super("No hay almacenamiento de archivos configurado.");
    this.name = "ArchivosNoDisponibles";
  }
}

/**
 * Para un sitio publicado sin archivos configurados. Guardar y pedir el enlace
 * fallan: la foto se pierde al reiniciar si solo estaba en memoria.
 */
export function archivosApagados(): Archivos {
  const rechazar = async (): Promise<never> => {
    throw new ArchivosNoDisponibles();
  };
  return { guardar: rechazar, enlace: rechazar };
}
