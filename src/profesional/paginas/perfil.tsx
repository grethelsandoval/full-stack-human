import { useState } from "react";
import type { PropsPagina } from "../../panel/Marco";
import { useDatos } from "../../panel/usarDatos";
import { Aviso, Boton, Cargando, ErrorConReintento } from "../../ui";
import {
  FormularioProfesional,
  type PerfilCargado,
} from "./bienvenida";
import "./perfil.css";

function iniciales(nombre: string | null) {
  const partes = (nombre ?? "").trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  return partes
    .slice(0, 2)
    .map((parte) => parte[0]?.toUpperCase() ?? "")
    .join("");
}

function Vista({
  perfil,
  correo,
  aviso,
  avisoSitio,
  abriendoSitio,
  onEditar,
  onAbrirSitio,
}: {
  perfil: PerfilCargado;
  correo: string;
  aviso: string;
  avisoSitio: string;
  abriendoSitio: boolean;
  onEditar: () => void;
  onAbrirSitio: () => void;
}) {
  return (
    <section className="prof-perfil">
      {aviso && <Aviso tono="ok">{aviso}</Aviso>}
      <div className="prof-perfil-ficha">
        <div className="prof-perfil-cabeza">
          {perfil.fotoUrl ? (
            <img
              className="prof-foto"
              src={perfil.fotoUrl}
              alt={perfil.nombre ?? "Tu foto"}
            />
          ) : (
            <span className="prof-iniciales" aria-hidden="true">
              {iniciales(perfil.nombre)}
            </span>
          )}
          <div className="prof-perfil-titulo">
            <h2>{perfil.nombre}</h2>
            <p>Profesional en psicología</p>
          </div>
          <Boton variante="secundario" onClick={onEditar}>
            Editar
          </Boton>
        </div>
        {perfil.fotoEstado === "no_disponible" && (
          <p role="status">La foto no está disponible por ahora.</p>
        )}
        {perfil.biografia && <p className="prof-perfil-bio">{perfil.biografia}</p>}
        <dl>
          <div>
            <dt>Idiomas en los que atiendes</dt>
            <dd>
              {perfil.idiomas.length > 0
                ? perfil.idiomas.join(", ")
                : "Por definir"}
            </dd>
          </div>
          <div>
            <dt>Correo de tu cuenta</dt>
            <dd>{correo}</dd>
          </div>
          <div>
            <dt>Zona horaria</dt>
            <dd>{perfil.zona ?? "Por definir"}</dd>
          </div>
          <div>
            <dt>Sala de Meet</dt>
            <dd>
              {perfil.salaMeet ? (
                <a href={perfil.salaMeet}>{perfil.salaMeet}</a>
              ) : (
                "Por definir"
              )}
            </dd>
          </div>
        </dl>
        {perfil.estado === "activa" && (
          <div className="prof-perfil-sitio">
            {avisoSitio && <Aviso tono="atencion">{avisoSitio}</Aviso>}
            <Boton
              variante="secundario"
              ocupado={abriendoSitio}
              onClick={onAbrirSitio}
            >
              Abrir el sitio de pacientes
            </Boton>
          </div>
        )}
      </div>
    </section>
  );
}

/** Mi perfil: edición, zona horaria y sala de Meet. Sin matrícula. */
export default function Perfil({ pedir, sesion }: PropsPagina) {
  const datos = useDatos<PerfilCargado>(pedir, "/api/profesional/perfil");
  const [editando, setEditando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [avisoSitio, setAvisoSitio] = useState("");
  const [abriendoSitio, setAbriendoSitio] = useState(false);
  const [guardado, setGuardado] = useState<PerfilCargado | null>(null);
  const perfil = guardado ?? (datos.estado === "listo" ? datos.datos : null);

  if (!perfil && datos.estado === "cargando") return <Cargando />;
  if (!perfil && datos.estado === "error") {
    return (
      <ErrorConReintento
        mensaje={datos.mensaje}
        onReintentar={datos.recargar}
        reintentando={datos.recargando}
      />
    );
  }
  if (!perfil) return <Cargando />;

  if (editando || perfil.estado === "invitada") {
    return (
      <FormularioProfesional
        pedir={pedir}
        perfil={perfil}
        ceja="Mi perfil"
        titulo="Edita tu perfil"
        conCuenta
        onCancelar={
          perfil.estado === "activa" ? () => setEditando(false) : undefined
        }
        onListo={(nuevo) => {
          setGuardado(nuevo);
          setEditando(false);
          setAviso("Guardamos tu perfil.");
        }}
      />
    );
  }

  async function abrirSitio() {
    setAvisoSitio("");
    setAbriendoSitio(true);
    try {
      const datos = await pedir<{ pase: string; url: string }>(
        "/api/profesional/pase-pacientes",
        { metodo: "POST" },
      );
      const destino = new URL(datos.url);
      destino.searchParams.delete("pase");
      destino.hash = `pase=${encodeURIComponent(datos.pase)}`;
      window.open(destino.toString(), "_blank", "noopener,noreferrer");
    } catch (error) {
      setAvisoSitio(
        error instanceof Error && error.message
          ? error.message
          : "Disponible pronto",
      );
    } finally {
      setAbriendoSitio(false);
    }
  }

  return (
    <Vista
      perfil={perfil}
      correo={sesion.correo}
      aviso={aviso}
      avisoSitio={avisoSitio}
      abriendoSitio={abriendoSitio}
      onEditar={() => {
        setAviso("");
        setEditando(true);
      }}
      onAbrirSitio={() => void abrirSitio()}
    />
  );
}
