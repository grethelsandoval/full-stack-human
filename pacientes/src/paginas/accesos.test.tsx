import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { firmarPeticion } from "../../../compartido/firma.ts";
import { crearEntorno as crearEntornoApp, type Entorno as EntornoApp } from "../../../pruebas/entorno.ts";
import {
  crearInscripcion,
  crearModuloPublicado,
  crearPersona,
  crearProfesional,
  crearSesion,
} from "../../../pruebas/semillas.ts";
import {
  crearEntorno as crearEntornoPacientes,
  profesional,
  type Entorno,
} from "../../pruebas/entorno.ts";
import { PaginaAccesos } from "./accesos";

const AHORA = "2026-12-17T12:00:00.000Z";
const URL_APP = "https://app.ejemplo.com";
const CLAVE_PACIENTES = "clave-de-prueba-pacientes-a-app-0003";
const NOTA = "Texto clinico de otra carpeta";

const CODIGO = "00000000-0000-4000-8000-0000000000b1";
const OTRO = "00000000-0000-4000-8000-0000000000b2";

beforeAll(() => {
  vi.stubEnv("FSH_FIRMA_APP_A_PACIENTES", "clave-de-prueba-app-a-pacientes-0001");
  vi.stubEnv("FSH_FIRMA_PACIENTES_A_APP", CLAVE_PACIENTES);
  vi.stubEnv("FSH_URL_APP", URL_APP);
});
afterAll(() => {
  vi.unstubAllEnvs();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function puente(app: EntornoApp, pacientes: Entorno) {
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const cruda = input instanceof Request ? input.url : String(input);
    const url = new URL(cruda, "http://localhost:3000");
    const solicitud = input instanceof Request ? input : new Request(url, init);
    if (url.pathname.startsWith("/api/accesos")) return pacientes.atender(solicitud);
    if (url.origin === URL_APP) return app.atender(solicitud);
    return new Response(null, { status: 502 });
  });
}

async function acceso(
  app: EntornoApp,
  profesionalId: string,
  codigo: string,
  accion: "abrir" | "cambiar",
  fecha: string,
) {
  const texto = JSON.stringify({
    tipo: "acceso",
    profesional: profesionalId,
    codigo,
    accion,
    fecha,
  });
  const encabezados = await firmarPeticion(
    { metodo: "POST", ruta: "/api/entrada", cuerpo: texto },
    CLAVE_PACIENTES,
    app.contexto.reloj().getTime(),
  );
  const respuesta = await app.pedir("POST", "/api/entrada", texto, encabezados);
  expect(respuesta.estado).toBe(204);
}

async function carpeta(
  db: EntornoApp["contexto"]["db"],
  profesionalId: string,
  codigo: string,
  cuando: Date,
) {
  const persona = await crearPersona(db, { codigo_paciente: codigo, nombre: "Builder Ejemplo" });
  const version = await crearModuloPublicado(db, profesionalId);
  const inscripcion = await crearInscripcion(db, persona.id, version.id);
  await crearSesion(db, inscripcion, profesionalId, { inicia_en: cuando });
}

describe("registro de accesos", () => {
  it("no aparecen carpetas de otras profesionales", async () => {
    const app = await crearEntornoApp({ ahora: AHORA });
    const una = await crearProfesional(app.contexto.db, { nombre: "Profesional 1" });
    const otra = await crearProfesional(app.contexto.db, { nombre: "Profesional 2" });
    await carpeta(app.contexto.db, una.id, CODIGO, new Date("2026-12-21T14:00:00.000Z"));
    await carpeta(app.contexto.db, otra.id, OTRO, new Date("2026-12-22T14:00:00.000Z"));
    await acceso(app, una.id, CODIGO, "abrir", "2026-12-17T15:00:00.000Z");
    await acceso(app, una.id, OTRO, "abrir", "2026-12-17T16:00:00.000Z");
    await acceso(app, otra.id, OTRO, "cambiar", "2026-12-17T17:00:00.000Z");

    const pacientes = await crearEntornoPacientes({
      ahora: AHORA,
      identidad: profesional(una.id),
    });
    puente(app, pacientes);
    render(<PaginaAccesos />);

    expect(await screen.findByText(CODIGO)).toBeInTheDocument();
    expect(screen.getByText("Abrió la carpeta")).toBeInTheDocument();
    expect(screen.queryByText(OTRO)).not.toBeInTheDocument();
    expect(screen.queryByText("Profesional 2")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /editar|borrar|eliminar/i })).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("Desde"), "2026-12-18");
    await userEvent.type(screen.getByLabelText("Hasta"), "2026-12-18");
    await userEvent.click(screen.getByRole("button", { name: "Filtrar" }));
    expect(await screen.findByText(/Aún no hay accesos/)).toBeInTheDocument();
    expect(screen.queryByText(CODIGO)).not.toBeInTheDocument();
    expect(screen.queryByText(OTRO)).not.toBeInTheDocument();

    await userEvent.clear(screen.getByLabelText("Desde"));
    await userEvent.type(screen.getByLabelText("Desde"), "2026-12-17");
    await userEvent.clear(screen.getByLabelText("Hasta"));
    await userEvent.type(screen.getByLabelText("Hasta"), "2026-12-17");
    await userEvent.click(screen.getByRole("button", { name: "Filtrar" }));
    expect(await screen.findByText(CODIGO)).toBeInTheDocument();
    expect(screen.queryByText(OTRO)).not.toBeInTheDocument();

    await app.cerrar();
    await pacientes.cerrar();
  });

  it("lo que aún no se entregó aparece como enviándose y no muestra el contenido", async () => {
    const app = await crearEntornoApp({ ahora: AHORA });
    const una = await crearProfesional(app.contexto.db, { nombre: "Profesional 1" });
    const pacientes = await crearEntornoPacientes({
      ahora: AHORA,
      identidad: profesional(una.id),
    });
    await pacientes.contexto.db.consultar(
      `insert into asignaciones (codigo, profesional_id, desde)
       values ($1, $2, $3)`,
      [CODIGO, una.id, new Date(AHORA)],
    );
    await pacientes.contexto.db.consultar(
      `insert into mensajes_salida (tipo, datos, creado_en) values
         ('acceso', $1, $2),
         ('acceso', $3, $4)`,
      [
        {
          profesional_id: una.id,
          codigo: CODIGO,
          accion: "abrir_carpeta",
          en: "2026-12-17T15:00:00.000Z",
        },
        new Date(AHORA),
        {
          profesional_id: una.id,
          codigo: OTRO,
          accion: "escribir_nota",
          en: "2026-12-17T16:00:00.000Z",
          nota: NOTA,
        },
        new Date(Date.parse(AHORA) + 1),
      ],
    );

    puente(app, pacientes);
    render(<PaginaAccesos />);

    expect(await screen.findByText("enviándose")).toBeInTheDocument();
    expect(screen.getByText(CODIGO)).toBeInTheDocument();
    expect(screen.queryByText(OTRO)).not.toBeInTheDocument();
    expect(screen.queryByText(NOTA)).not.toBeInTheDocument();
    expect(screen.queryByText(/escribir_nota/)).not.toBeInTheDocument();

    await app.cerrar();
    await pacientes.cerrar();
  });
});
