const ESTADOS = {
  sin_sesion: 401,
  sin_permiso: 403,
  no_encontrado: 404,
  conflicto: 409,
  no_valido: 422,
} as const;

/**
 * Error que la persona puede ver: código estable y mensaje en español, sin
 * detalles internos. Cualquier otro error responde 500 con un mensaje genérico.
 */
export class ErrorApi extends Error {
  readonly codigo: string;
  readonly estado: number;

  constructor(codigo: string, estado: number, mensaje: string) {
    super(mensaje);
    this.name = "ErrorApi";
    this.codigo = codigo;
    this.estado = estado;
  }
}

const crear =
  (codigo: keyof typeof ESTADOS, porDefecto: string) =>
  (mensaje = porDefecto) =>
    new ErrorApi(codigo, ESTADOS[codigo], mensaje);

export const sinSesion = crear("sin_sesion", "Inicia sesión para continuar.");
export const sinPermiso = crear(
  "sin_permiso",
  "Tu cuenta no tiene acceso a esta sección.",
);
export const noEncontrado = crear(
  "no_encontrado",
  "No encontramos lo que buscas.",
);
export const conflicto = crear(
  "conflicto",
  "Esto cambió mientras lo veías. Actualiza e inténtalo otra vez.",
);
export const noValido = crear(
  "no_valido",
  "Revisa los datos e inténtalo otra vez.",
);
