import { useState } from "react";
import {
  Award,
  CalendarClock,
  Clock,
  LayoutGrid,
  ShieldCheck,
} from "lucide-react";
import {
  armarAviso,
  CATEGORIAS,
  categoriaDe,
  cuandoLlego,
  type IdCategoria,
  type PreferenciasCorreo,
} from "../../dominio/avisos";
import { Aviso, Boton, Filtros, Vacio } from "../../ui";
import type { AvisoRecibido } from "../datos/avisos";
import { TopBar } from "../ui";
import "../estilos/avisos.css";

const ICONO: Record<IdCategoria, typeof Clock> = {
  cambios: CalendarClock,
  recordatorios: Clock,
  pagos: ShieldCheck,
  certificados: Award,
  modulos: LayoutGrid,
};

type Filtro = "todos" | "nuevos";

function resumen(sinLeer: number) {
  if (sinLeer === 0) return "Estás al día.";
  if (sinLeer === 1) return "Tienes 1 aviso sin leer.";
  return `Tienes ${sinLeer} avisos sin leer.`;
}

export default function Notices({
  avisos,
  sinLeer,
  correo,
  preferencias,
  ahora,
  zona,
  onAbrir,
  onMarcarTodos,
  onPreferencias,
  onPanel,
}: {
  avisos: AvisoRecibido[];
  sinLeer: number;
  correo: string;
  preferencias: PreferenciasCorreo;
  ahora: Date;
  zona: string;
  onAbrir: (aviso: AvisoRecibido, destino: string) => void;
  onMarcarTodos: () => Promise<void>;
  onPreferencias: (preferencias: PreferenciasCorreo) => Promise<void>;
  onPanel: () => void;
}) {
  const [vista, setVista] = useState<"lista" | "correo">("lista");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [listo, setListo] = useState(false);

  if (vista === "correo")
    return (
      <Preferencias
        correo={correo}
        preferencias={preferencias}
        onGuardar={onPreferencias}
        onVolver={() => setVista("lista")}
      />
    );

  const visibles =
    filtro === "nuevos" ? avisos.filter((aviso) => !aviso.leido) : avisos;

  return (
    <main className="fa-main fa-with-tabs fa-avisos">
      <div className="fa-page">
        <header className="fa-avisos-cabecera">
          <div>
            <h1 className="fa-h1">Mis avisos</h1>
            {avisos.length > 0 && (
              <p className="fa-muted fa-mt-8">{resumen(sinLeer)}</p>
            )}
          </div>
          <div className="fa-avisos-acciones">
            {sinLeer > 0 && (
              <Boton
                variante="secundario"
                compacto
                onClick={async () => {
                  await onMarcarTodos();
                  setListo(true);
                }}
              >
                Marcar todos como leídos
              </Boton>
            )}
            <Boton
              variante="secundario"
              compacto
              onClick={() => setVista("correo")}
            >
              Elegir qué recibo
            </Boton>
          </div>
        </header>

        {listo && sinLeer === 0 && (
          <Aviso tono="ok">Listo. Marcaste todos tus avisos como leídos.</Aviso>
        )}

        {avisos.length === 0 ? (
          <Vacio
            titulo="Todavía no tienes avisos"
            emocion="calma"
            accion={<Boton onClick={onPanel}>Ir a mi Panel</Boton>}
          >
            Aquí te contaremos sobre tus sesiones, tus pagos y tus certificados.
          </Vacio>
        ) : (
          <>
            <Filtros
              etiqueta="Qué avisos ver"
              valor={filtro}
              onCambiar={setFiltro}
              opciones={[
                { valor: "todos", texto: `Todos (${avisos.length})` },
                { valor: "nuevos", texto: `Sin leer (${sinLeer})` },
              ]}
            />
            {visibles.length === 0 ? (
              <p className="fa-avisos-ninguno">No tienes avisos sin leer.</p>
            ) : (
              <ul className="fa-avisos-lista" aria-label="Tus avisos">
                {visibles.map((recibido) => {
                  const texto = armarAviso(recibido.aviso, zona);
                  const Icono = ICONO[categoriaDe(recibido.aviso.tipo)];
                  return (
                    <li key={recibido.id}>
                      <a
                        href={texto.destino}
                        className={`fa-aviso${recibido.leido ? "" : " is-nuevo"}`}
                        onClick={(evento) => {
                          evento.preventDefault();
                          onAbrir(recibido, texto.destino);
                        }}
                      >
                        <span className="fa-aviso-icono" aria-hidden="true">
                          <Icono size={20} />
                        </span>
                        <span className="fa-aviso-cuerpo">
                          <span className="fa-aviso-titulo">
                            {texto.titulo}
                          </span>
                          <span className="fa-aviso-texto">{texto.texto}</span>
                          <span className="fa-aviso-cuando">
                            {cuandoLlego(
                              new Date(recibido.creadoEn),
                              ahora,
                              zona,
                            )}
                          </span>
                        </span>
                        {!recibido.leido && (
                          <span className="fa-aviso-nuevo">Nuevo</span>
                        )}
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>
    </main>
  );
}

function Preferencias({
  correo,
  preferencias,
  onGuardar,
  onVolver,
}: {
  correo: string;
  preferencias: PreferenciasCorreo;
  onGuardar: (preferencias: PreferenciasCorreo) => Promise<void>;
  onVolver: () => void;
}) {
  const [guardado, setGuardado] = useState(false);
  return (
    <main className="fa-main fa-with-tabs fa-avisos">
      <TopBar title="Mis avisos" onBack={onVolver} />
      <div className="fa-page fa-pt-0">
        <h1 className="fa-h1">Elige qué avisos recibes por correo</h1>
        <p className="fa-muted fa-mt-8">
          En la app los ves todos. Aquí decides cuáles te llegan también
          {correo ? ` a ${correo}` : " por correo"}.
        </p>
        <ul className="fa-avisos-preferencias">
          {CATEGORIAS.map((categoria) => {
            const encendida =
              categoria.obligatoria || preferencias[categoria.id] !== false;
            const id = `aviso-correo-${categoria.id}`;
            return (
              <li key={categoria.id}>
                <div>
                  <p id={`${id}-titulo`} className="fa-aviso-titulo">
                    {categoria.titulo}
                  </p>
                  <p id={`${id}-detalle`} className="fa-aviso-texto">
                    {categoria.detalle}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  className="fa-interruptor"
                  aria-checked={encendida}
                  aria-labelledby={`${id}-titulo`}
                  aria-describedby={`${id}-detalle`}
                  disabled={categoria.obligatoria}
                  onClick={async () => {
                    await onGuardar({
                      ...preferencias,
                      [categoria.id]: !encendida,
                    });
                    setGuardado(true);
                  }}
                >
                  <span aria-hidden="true" />
                </button>
                <span className="fa-interruptor-estado" aria-hidden="true">
                  {categoria.obligatoria
                    ? "Siempre"
                    : encendida
                      ? "Activado"
                      : "Desactivado"}
                </span>
              </li>
            );
          })}
        </ul>
        {guardado && <Aviso tono="ok">Guardado.</Aviso>}
        <Boton variante="secundario" className="fa-mt-24" onClick={onVolver}>
          Volver a Mis avisos
        </Boton>
      </div>
    </main>
  );
}
