import { useState, type ReactNode } from "react";
import {
  CAPAS,
  type Capa,
  type Contenido,
  type ErroresDeModulo,
  MAXIMO_DESCRIPCION,
  validar,
} from "../../dominio/modulos";
import type { PropsPagina } from "../../panel/Marco";
import { ErrorDePeticion, useDatos } from "../../panel/usarDatos";
import {
  Aviso,
  Boton,
  Campo,
  Cargando,
  ErrorConReintento,
  Vacio,
} from "../../ui";
import "./modulos.css";

type Estado = "borrador" | "en_revision" | "devuelta" | "publicada";

interface VersionDeProfesional extends Contenido {
  id: string;
  moduloId: string;
  numero: number;
  estado: Estado;
  comentario: string | null;
}

interface ModuloDeProfesional {
  id: string;
  versiones: VersionDeProfesional[];
}

interface ProfesionalVisible {
  nombre: string | null;
  foto: string | null;
  biografia: string | null;
  idiomas: string[];
}

interface Lista {
  profesional: ProfesionalVisible;
  modulos: ModuloDeProfesional[];
}

interface Valores {
  nombre: string;
  sesiones: string;
  minutos: string;
  capa: Capa | null;
  descripcion: string;
  pautas: string;
}

interface Formulario {
  moduloId: string | null;
  versionId: string | null;
  modo: "crear" | "editar" | "version";
  nombrePublicado: string | null;
  valores: Valores;
}

type Vista =
  | { tipo: "lista" }
  | { tipo: "formulario"; formulario: Formulario }
  | { tipo: "previa"; formulario: Formulario; puedeEnviar: boolean };

const NOMBRE_CAPA: Record<Capa, string> = {
  runtime: "Runtime",
  api: "API",
  merge: "Merge",
  firewall: "Firewall",
  fork: "Fork",
};

const ETIQUETA: Record<Estado, string> = {
  borrador: "Borrador",
  en_revision: "En revisión",
  devuelta: "Devuelto",
  publicada: "Publicado",
};

const VACIOS: Valores = {
  nombre: "",
  sesiones: "",
  minutos: "",
  capa: null,
  descripcion: "",
  pautas: "",
};

const AVISOS = {
  borrador: "Borrador guardado. Puedes seguir cuando quieras.",
  enviaste:
    "Enviaste tu módulo. Administración lo revisa y lo publica, o te lo devuelve con comentarios.",
};

function numeroDe(texto: string): number | null {
  const limpio = texto.trim();
  if (limpio === "") return null;
  if (!/^\d+$/.test(limpio)) return Number.NaN;
  return Number(limpio);
}

function aContenido(valores: Valores): Contenido {
  return {
    nombre: valores.nombre,
    sesiones: numeroDe(valores.sesiones),
    minutos: numeroDe(valores.minutos),
    capa: valores.capa,
    descripcion: valores.descripcion,
    pautas: valores.pautas,
  };
}

function desdeVersion(
  version: VersionDeProfesional,
  modo: Formulario["modo"],
  nombrePublicado: string | null,
): Formulario {
  return {
    moduloId: version.moduloId,
    versionId: version.id,
    modo,
    nombrePublicado,
    valores: {
      nombre: version.nombre,
      sesiones: version.sesiones === null ? "" : String(version.sesiones),
      minutos: version.minutos === null ? "" : String(version.minutos),
      capa: version.capa,
      descripcion: version.descripcion,
      pautas: version.pautas,
    },
  };
}

function ultimaDe(modulo: ModuloDeProfesional) {
  return modulo.versiones[modulo.versiones.length - 1];
}

function puedeNuevaVersion(versiones: VersionDeProfesional[]) {
  return (
    versiones.some((version) => version.estado === "publicada") &&
    versiones.every((version) => version.estado === "publicada")
  );
}

function etiqueta(modulo: ModuloDeProfesional) {
  return ETIQUETA[ultimaDe(modulo).estado];
}

function tituloDe(modo: Formulario["modo"]) {
  if (modo === "version") return "Crea una versión nueva";
  if (modo === "editar") return "Completa tu módulo";
  return "Crea tu módulo";
}

function mensajeDe(error: unknown) {
  return error instanceof ErrorDePeticion
    ? error.message
    : "No pudimos guardar el módulo. Inténtalo otra vez.";
}

function erroresDeBorrador(contenido: Contenido): ErroresDeModulo {
  const errores: ErroresDeModulo = {};
  const guardable = (n: number | null) =>
    n === null || (Number.isInteger(n) && n >= 1);
  if (!guardable(contenido.sesiones)) errores.sesiones = "Escribe 1 o más.";
  if (!guardable(contenido.minutos)) errores.minutos = "Escribe 1 o más.";
  if (contenido.descripcion.length > MAXIMO_DESCRIPCION)
    errores.descripcion = `Usa ${MAXIMO_DESCRIPCION} caracteres o menos.`;
  if (contenido.capa !== null && !CAPAS.includes(contenido.capa))
    errores.capa = "Elige una capa.";
  return errores;
}

function iniciales(nombre: string) {
  const letras = nombre
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0] ?? "");
  return letras.join("").toUpperCase() || "·";
}

export default function Modulos({ pedir }: PropsPagina) {
  const datos = useDatos<Lista>(pedir, "/api/profesional/modulos");
  const [vista, setVista] = useState<Vista>({ tipo: "lista" });
  const [aviso, setAviso] = useState<keyof typeof AVISOS | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  const [errores, setErrores] = useState<ErroresDeModulo>({});
  const [ocupado, setOcupado] = useState<"enviar" | "guardar" | "version" | null>(
    null,
  );

  const profesional = datos.estado === "listo" ? datos.datos.profesional : null;

  function abrirNuevo() {
    setFallo(null);
    setErrores({});
    setAviso(null);
    setVista({
      tipo: "formulario",
      formulario: {
        moduloId: null,
        versionId: null,
        modo: "crear",
        nombrePublicado: null,
        valores: VACIOS,
      },
    });
  }

  function abrirEdicion(modulo: ModuloDeProfesional) {
    const ultima = ultimaDe(modulo);
    setFallo(null);
    setErrores({});
    setAviso(null);
    setVista({
      tipo: "formulario",
      formulario: desdeVersion(ultima, "editar", null),
    });
  }

  async function crearVersion(modulo: ModuloDeProfesional) {
    setOcupado("version");
    setFallo(null);
    try {
      const creada = await pedir<VersionDeProfesional>(
        `/api/profesional/modulos/${modulo.id}/versiones`,
        { metodo: "POST" },
      );
      const publicada = [...modulo.versiones]
        .reverse()
        .find((version) => version.estado === "publicada");
      setVista({
        tipo: "formulario",
        formulario: desdeVersion(
          creada,
          "version",
          publicada?.nombre || creada.nombre,
        ),
      });
      datos.recargar();
    } catch (error) {
      setFallo(mensajeDe(error));
    } finally {
      setOcupado(null);
    }
  }

  function cambiar(parcial: Partial<Valores>) {
    setVista((actual) => {
      if (actual.tipo !== "formulario") return actual;
      return {
        tipo: "formulario",
        formulario: {
          ...actual.formulario,
          valores: { ...actual.formulario.valores, ...parcial },
        },
      };
    });
  }

  async function guardar(actual: Formulario, enviarAhora: boolean) {
    if (ocupado) return;
    const contenido = aContenido(actual.valores);
    const encontrados = enviarAhora
      ? validar(contenido)
      : erroresDeBorrador(contenido);
    if (Object.keys(encontrados).length > 0) {
      setErrores(encontrados);
      setFallo("No se guardó. Corrige los campos marcados.");
      setVista({ tipo: "formulario", formulario: actual });
      return;
    }
    setErrores({});
    setFallo(null);
    setOcupado(enviarAhora ? "enviar" : "guardar");
    try {
      if (!actual.versionId) {
        await pedir("/api/profesional/modulos", {
          metodo: "POST",
          cuerpo: enviarAhora ? { ...contenido, enviar: true } : contenido,
        });
      } else {
        await pedir(`/api/profesional/modulos/versiones/${actual.versionId}`, {
          metodo: "PATCH",
          cuerpo: contenido,
        });
        if (enviarAhora) {
          await pedir(
            `/api/profesional/modulos/versiones/${actual.versionId}/enviar`,
            { metodo: "POST" },
          );
        }
      }
      setAviso(enviarAhora ? "enviaste" : "borrador");
      setVista({ tipo: "lista" });
      datos.recargar();
    } catch (error) {
      setFallo(mensajeDe(error));
      setVista({ tipo: "formulario", formulario: actual });
    } finally {
      setOcupado(null);
    }
  }

  let cuerpo: ReactNode;
  if (vista.tipo === "formulario") {
    cuerpo = (
      <FormularioModulo
        formulario={vista.formulario}
        errores={errores}
        ocupado={ocupado}
        onCambiar={cambiar}
        onVolver={() => {
          setFallo(null);
          setVista({ tipo: "lista" });
          datos.recargar();
        }}
        onPrevia={() =>
          setVista({
            tipo: "previa",
            formulario: vista.formulario,
            puedeEnviar: true,
          })
        }
        onGuardar={(enviarAhora) => void guardar(vista.formulario, enviarAhora)}
      />
    );
  } else if (vista.tipo === "previa") {
    cuerpo = (
      <VistaPrevia
        contenido={aContenido(vista.formulario.valores)}
        profesional={profesional}
        puedeEnviar={vista.puedeEnviar}
        ocupado={ocupado === "enviar"}
        onVolver={() =>
          setVista(
            vista.puedeEnviar
              ? { tipo: "formulario", formulario: vista.formulario }
              : { tipo: "lista" },
          )
        }
        onEnviar={() => void guardar(vista.formulario, true)}
      />
    );
  } else if (datos.estado === "cargando" || datos.recargando) {
    // Al recargar no se muestra la lista vieja: diría «Publicado» un instante.
    cuerpo =
      datos.estado === "cargando" ? (
        <Cargando />
      ) : (
        <p className="pr-modulos-espera" aria-busy="true">
          Guardando…
        </p>
      );
  } else if (datos.estado === "error") {
    cuerpo = (
      <ErrorConReintento
        mensaje={datos.mensaje}
        onReintentar={datos.recargar}
        reintentando={datos.recargando}
      />
    );
  } else if (datos.datos.modulos.length === 0) {
    cuerpo = (
      <Vacio
        titulo="Crea tu primer módulo"
        accion={<Boton onClick={abrirNuevo}>Crear un módulo</Boton>}
      >
        Dinos el nombre, de qué trata y qué se trabaja en cada sesión. Puedes
        guardarlo como borrador.
      </Vacio>
    );
  } else {
    cuerpo = (
      <Lista
        modulos={datos.datos.modulos}
        ocupado={ocupado === "version"}
        onNuevo={abrirNuevo}
        onEditar={abrirEdicion}
        onVersion={(modulo) => void crearVersion(modulo)}
        onPrevia={(version) =>
          setVista({
            tipo: "previa",
            formulario: desdeVersion(version, "editar", null),
            puedeEnviar: false,
          })
        }
      />
    );
  }

  return (
    <div className="pr-modulos">
      {aviso && (
        <Aviso tono="ok">
          <strong>{AVISOS[aviso].split(".")[0]}.</strong>
          {AVISOS[aviso].slice(AVISOS[aviso].indexOf(".") + 1)}
        </Aviso>
      )}
      {fallo && vista.tipo !== "lista" && <Aviso tono="error">{fallo}</Aviso>}
      {cuerpo}
    </div>
  );
}

function Lista({
  modulos,
  ocupado,
  onNuevo,
  onEditar,
  onVersion,
  onPrevia,
}: {
  modulos: ModuloDeProfesional[];
  ocupado: boolean;
  onNuevo: () => void;
  onEditar: (modulo: ModuloDeProfesional) => void;
  onVersion: (modulo: ModuloDeProfesional) => void;
  onPrevia: (version: VersionDeProfesional) => void;
}) {
  return (
    <>
      <div className="pr-modulos-cabecera">
        <h2>Mis módulos</h2>
        <Boton onClick={onNuevo}>Crear un módulo</Boton>
      </div>
      <p className="pr-modulos-intro">
        Los builders eligen el módulo. Tú acompañas sus sesiones individuales.
      </p>
      <ul className="pr-modulos-lista">
        {modulos.map((modulo) => (
          <li key={modulo.id}>
            <Tarjeta
              modulo={modulo}
              ocupado={ocupado}
              onEditar={() => onEditar(modulo)}
              onVersion={() => onVersion(modulo)}
              onPrevia={() => onPrevia(ultimaDe(modulo))}
            />
          </li>
        ))}
      </ul>
    </>
  );
}

function Tarjeta({
  modulo,
  ocupado,
  onEditar,
  onVersion,
  onPrevia,
}: {
  modulo: ModuloDeProfesional;
  ocupado: boolean;
  onEditar: () => void;
  onVersion: () => void;
  onPrevia: () => void;
}) {
  const ultima = ultimaDe(modulo);
  const tituloId = `modulo-${modulo.id}`;
  const nombre = ultima.nombre.trim() || "Módulo sin nombre";
  const nueva = puedeNuevaVersion(modulo.versiones);
  const hayPublicada = modulo.versiones.some(
    (version) => version.estado === "publicada",
  );
  return (
    <article className="pr-modulos-tarjeta" aria-labelledby={tituloId}>
      <header className="pr-modulos-tarjeta-cabecera">
        <h3 id={tituloId}>{nombre}</h3>
        <p className={`pr-modulos-estado pr-modulos-estado--${ultima.estado}`}>
          {etiqueta(modulo)}
        </p>
      </header>
      <p className="pr-modulos-descripcion">
        {ultima.descripcion.trim() || "Sin descripción todavía."}
      </p>
      <p className="pr-modulos-meta">{lineaDe(ultima)}</p>
      {ultima.estado !== "publicada" && hayPublicada && (
        <p className="pr-modulos-nota">
          La versión publicada sigue en el catálogo hasta que administración
          publique esta. Quienes ya empezaron siguen con la suya.
        </p>
      )}
      {ultima.estado === "devuelta" && (
        <div className="pr-modulos-devuelto">
          {ultima.comentario && (
            <p>
              Comentario de administración: «{ultima.comentario}»
            </p>
          )}
          <p>
            Tu módulo no se publicó. Nada se perdió: corrígelo y envíalo otra
            vez.
          </p>
        </div>
      )}
      <div className="pr-modulos-acciones">
        {ultima.estado === "en_revision" ? (
          <Boton variante="secundario" onClick={onPrevia}>
            Ver la versión
          </Boton>
        ) : (
          <Boton variante="secundario" onClick={onPrevia}>
            Vista previa
          </Boton>
        )}
        {ultima.estado === "borrador" && (
          <Boton onClick={onEditar}>Editar</Boton>
        )}
        {ultima.estado === "devuelta" && (
          <Boton onClick={onEditar}>Corregir mi módulo</Boton>
        )}
        {nueva && (
          <Boton ocupado={ocupado} onClick={onVersion}>
            Crear versión nueva
          </Boton>
        )}
      </div>
    </article>
  );
}

function lineaDe(version: VersionDeProfesional) {
  const sesiones =
    version.sesiones && version.minutos
      ? `${version.sesiones} ${version.sesiones === 1 ? "sesión individual" : "sesiones individuales"} · ${version.minutos} minutos cada una`
      : "Sesiones por completar";
  const capa = version.capa
    ? `Capa ${NOMBRE_CAPA[version.capa]}`
    : "Sin capa todavía";
  return `${sesiones} · ${capa}`;
}

function FormularioModulo({
  formulario,
  errores,
  ocupado,
  onCambiar,
  onVolver,
  onPrevia,
  onGuardar,
}: {
  formulario: Formulario;
  errores: ErroresDeModulo;
  ocupado: "enviar" | "guardar" | "version" | null;
  onCambiar: (parcial: Partial<Valores>) => void;
  onVolver: () => void;
  onPrevia: () => void;
  onGuardar: (enviarAhora: boolean) => void;
}) {
  const { valores } = formulario;
  return (
    <form
      className="pr-modulos-form"
      onSubmit={(evento) => {
        evento.preventDefault();
        onGuardar(true);
      }}
    >
      <Boton type="button" variante="secundario" onClick={onVolver}>
        <span aria-hidden="true">← </span>
        Mis módulos
      </Boton>
      <h2>{tituloDe(formulario.modo)}</h2>
      {formulario.modo === "version" && (
        <p className="pr-modulos-nota">
          Versión nueva de «{formulario.nombrePublicado}». La publicada sigue
          en el catálogo hasta que administración publique esta. Quienes ya
          empezaron siguen con la suya.
        </p>
      )}
      <Campo
        etiqueta="Nombre del módulo"
        error={errores.nombre}
      >
        {(control) => (
          <input
            {...control}
            value={valores.nombre}
            placeholder="Por ejemplo, Regulación de metas"
            onChange={(evento) => onCambiar({ nombre: evento.target.value })}
          />
        )}
      </Campo>
      <div className="pr-modulos-numeros">
        <Campo etiqueta="Número de sesiones" error={errores.sesiones}>
          {(control) => (
            <input
              {...control}
              inputMode="numeric"
              value={valores.sesiones}
              onChange={(evento) =>
                onCambiar({ sesiones: evento.target.value })
              }
            />
          )}
        </Campo>
        <Campo etiqueta="Minutos por sesión" error={errores.minutos}>
          {(control) => (
            <input
              {...control}
              inputMode="numeric"
              value={valores.minutos}
              onChange={(evento) => onCambiar({ minutos: evento.target.value })}
            />
          )}
        </Campo>
      </div>
      <fieldset className="pr-modulos-capas">
        <legend>Capa del módulo</legend>
        <div
          className="pr-modulos-opciones"
          role="radiogroup"
          aria-label="Capa del módulo"
          aria-invalid={errores.capa ? true : undefined}
        >
          {CAPAS.map((capa) => (
            <label key={capa} className={`pr-modulos-capa pr-modulos-capa--${capa}`}>
              <input
                type="radio"
                name="capa"
                value={capa}
                checked={valores.capa === capa}
                onChange={() => onCambiar({ capa })}
              />
              {NOMBRE_CAPA[capa]}
            </label>
          ))}
        </div>
        {errores.capa && (
          <p className="pr-modulos-error" role="alert">
            {errores.capa}
          </p>
        )}
      </fieldset>
      <Campo
        etiqueta="Descripción corta"
        error={errores.descripcion}
        ayuda={`La ven los builders en el catálogo. ${valores.descripcion.length} de ${MAXIMO_DESCRIPCION} caracteres`}
      >
        {(control) => (
          <textarea
            {...control}
            rows={3}
            value={valores.descripcion}
            placeholder="Qué logra la persona, en una o dos frases"
            onChange={(evento) =>
              onCambiar({ descripcion: evento.target.value })
            }
          />
        )}
      </Campo>
      <Campo
        etiqueta="Pautas del módulo"
        error={errores.pautas}
        ayuda={
          <>
            Las ven los builders antes de agendar.{" "}
            <span className="pr-modulos-notas">
              No escribas aquí notas sobre personas.
            </span>
          </>
        }
      >
        {(control) => (
          <textarea
            {...control}
            rows={5}
            value={valores.pautas}
            placeholder="Qué se trabaja en cada sesión: objetivo, actividades, práctica y materiales"
            onChange={(evento) => onCambiar({ pautas: evento.target.value })}
          />
        )}
      </Campo>
      <div className="pr-modulos-acciones">
        <Boton type="submit" ocupado={ocupado === "enviar"} disabled={ocupado !== null}>
          Enviar a revisión
        </Boton>
        <Boton
          type="button"
          variante="secundario"
          disabled={ocupado !== null}
          onClick={onPrevia}
        >
          Ver vista previa
        </Boton>
        <Boton
          type="button"
          variante="secundario"
          className="pr-modulos-guardar"
          ocupado={ocupado === "guardar"}
          disabled={ocupado !== null && ocupado !== "guardar"}
          onClick={() => onGuardar(false)}
        >
          Guardar borrador
        </Boton>
      </div>
    </form>
  );
}

function VistaPrevia({
  contenido,
  profesional,
  puedeEnviar,
  ocupado,
  onVolver,
  onEnviar,
}: {
  contenido: Contenido;
  profesional: ProfesionalVisible | null;
  puedeEnviar: boolean;
  ocupado: boolean;
  onVolver: () => void;
  onEnviar: () => void;
}) {
  const sesiones =
    contenido.sesiones !== null &&
    Number.isInteger(contenido.sesiones) &&
    contenido.sesiones >= 1
      ? contenido.sesiones
      : null;
  const minutos =
    contenido.minutos !== null &&
    Number.isInteger(contenido.minutos) &&
    contenido.minutos >= 1
      ? contenido.minutos
      : null;
  const circulos = sesiones === null ? 0 : Math.min(sesiones, 12);
  const nombre = profesional?.nombre?.trim() || null;
  return (
    <section className="pr-modulos-vista" aria-label="Vista previa del módulo">
      <Boton type="button" variante="secundario" onClick={onVolver}>
        <span aria-hidden="true">← </span>
        {puedeEnviar ? "Seguir editando" : "Mis módulos"}
      </Boton>
      <p className="pr-modulos-vista-aviso">
        Vista previa: así lo verá un builder en el catálogo.
      </p>
      <div className="pr-modulos-vista-cuerpo">
        <div className="pr-modulos-vista-principal">
          <h2>{contenido.nombre.trim() || "Nombre del módulo"}</h2>
          <p>
            {contenido.descripcion.trim() ||
              "Aquí aparecerá la descripción corta."}
          </p>
          <ul className="pr-modulos-chips">
            <li>
              {contenido.capa
                ? `Capa ${NOMBRE_CAPA[contenido.capa]}`
                : "Sin capa"}
            </li>
            {sesiones !== null && (
              <li>{sesiones === 1 ? "1 sesión" : `${sesiones} sesiones`}</li>
            )}
            {minutos !== null && <li>{minutos} minutos cada una</li>}
            <li>Individuales, por Google Meet</li>
          </ul>
          {circulos > 0 && (
            <>
              <h3>{sesiones === 1 ? "Tu sesión" : "Tus sesiones"}</h3>
              <ol className="pr-modulos-circulos" aria-label="Sesiones del módulo">
                {Array.from({ length: circulos }, (_, indice) => (
                  <li key={indice}>{indice + 1}</li>
                ))}
              </ol>
            </>
          )}
          <h3>Pautas del módulo</h3>
          <p className="pr-modulos-pautas">
            {contenido.pautas.trim() || "Aquí aparecerán las pautas."}
          </p>
          {puedeEnviar && (
            <div className="pr-modulos-acciones">
              <Boton variante="secundario" onClick={onVolver}>
                Seguir editando
              </Boton>
              <Boton ocupado={ocupado} onClick={onEnviar}>
                Enviar a revisión
              </Boton>
            </div>
          )}
        </div>
        <aside className="pr-modulos-vista-lado">
          <section className="pr-modulos-precio" aria-label="Precio por sesión">
            <h3>Precio por sesión</h3>
            <p>En evaluación</p>
          </section>
          <section className="pr-modulos-acompanante">
            <h3>Quién te acompaña</h3>
            <div className="pr-modulos-persona">
              {profesional?.foto && nombre ? (
                <img src={profesional.foto} alt={`Foto de ${nombre}`} />
              ) : (
                <span aria-hidden="true">{iniciales(nombre ?? "")}</span>
              )}
              <div>
                {nombre && <b>{nombre}</b>}
                {profesional?.biografia && <p>{profesional.biografia}</p>}
                {profesional && profesional.idiomas.length > 0 && (
                  <p>{profesional.idiomas.join(", ")}</p>
                )}
              </div>
            </div>
          </section>
        </aside>
      </div>
    </section>
  );
}
