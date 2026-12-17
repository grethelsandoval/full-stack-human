import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../../pruebas/entorno.ts";
import { crearSesion, sembrar } from "../../pruebas/semillas.ts";
import { crearPedir } from "../panel/usarDatos";
import Verificar from "./Verificar";

const ORIGEN = "https://app.ejemplo.com";

let entorno: Entorno;
let datos: Awaited<ReturnType<typeof sembrar>>;
let enlace: string;

beforeEach(async () => {
  document.head.innerHTML = "";
  document.title = "";
  entorno = await crearEntorno();
  datos = await sembrar(entorno.contexto.db);
  for (let numero = 1; numero <= 5; numero++) {
    await crearSesion(
      entorno.contexto.db,
      datos.inscripcion,
      datos.profesional.id,
      {
        numero,
        estado: "confirmada",
        inicia_en: new Date(Date.UTC(2026, 10, numero + 1, 14)),
      },
    );
  }
  const builder = entorno.como({
    id: datos.builder.id,
    correo: datos.builder.correo ?? "",
    rol: "builder",
  });
  const respuesta = await builder.pedir("POST", "/api/certificados", {
    moduloId: datos.version.modulo_id,
  });
  enlace = respuesta.cuerpo.enlace;
});

/** Abre el enlace como cualquiera, sin entrar a la app. */
function abrir(
  direccion: string,
  enviar: (solicitud: Request) => Promise<Response> = entorno.como(null)
    .atender,
) {
  const url = new URL(direccion, ORIGEN);
  return render(
    <Verificar
      camino={url.pathname}
      busqueda={url.search}
      pedir={crearPedir(enviar, ORIGEN)}
    />,
  );
}

const codigo = () => new URL(enlace, ORIGEN).searchParams.get("c")!;

describe("CP-J-01: verificar un certificado", () => {
  it("cualquiera, sin entrar, ve que es válido", async () => {
    abrir(enlace);
    expect(await screen.findByText("✓ Certificado válido")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Builder Ejemplo" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Módulo de ejemplo · Runtime (Autogestión)"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Emitido el 17 de diciembre de 2026 por Full Stack Human",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("ID FSH-2026-000001")).toBeInTheDocument();
  });

  it("no se indexa y el título no trae datos privados", async () => {
    const { container } = abrir(enlace);
    await screen.findByText("✓ Certificado válido");
    expect(
      document.head
        .querySelector('meta[name="robots"]')
        ?.getAttribute("content"),
    ).toBe("noindex");
    expect(document.title).not.toContain("Builder Ejemplo");
    expect(document.title).not.toContain(codigo());
    const texto = container.textContent ?? "";
    expect(texto).not.toContain(datos.builder.correo!);
    expect(texto).not.toContain(codigo());
  });
});

describe("CP-J-02: certificado falso", () => {
  const otroCodigo = () =>
    `${codigo().slice(0, -1)}${codigo().endsWith("0") ? "1" : "0"}`;

  it.each([
    [
      "un código cambiado",
      () => `/verificar/FSH-2026-000001?c=${otroCodigo()}`,
    ],
    ["un ID inventado", () => `/verificar/FSH-2026-000777?c=${codigo()}`],
    ["sin código", () => "/verificar/FSH-2026-000001"],
    ["un ID con otra forma", () => "/verificar/no-es-un-id"],
    ["sin ID", () => "/verificar/"],
  ])("%s: dice que no existe", async (_, direccion) => {
    const { container } = abrir(direccion());
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "No existe un certificado con este ID",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("No encontrado")).toBeInTheDocument();
    expect(
      screen.getByText(/Los ID tienen la forma FSH-AAAA-000000/),
    ).toBeInTheDocument();
    expect(container.textContent).not.toContain("Builder Ejemplo");
    expect(container.textContent).not.toContain("válido");
  });

  it("un certificado anulado dice que ya no es válido, sin el nombre", async () => {
    await entorno
      .como({ id: "a-1", correo: "admin@ejemplo.com", rol: "administracion" })
      .pedir("POST", "/api/admin/certificados/FSH-2026-000001/anular", {
        motivo: "Emitido por error",
      });
    const { container } = abrir(enlace);
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Este certificado ya no es válido",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Certificado revocado")).toBeInTheDocument();
    expect(container.textContent).not.toContain("Builder Ejemplo");
    expect(container.textContent).not.toContain("Emitido por error");
  });

  it("un 404 que no viene de la verificación no dice que es falso", async () => {
    abrir(enlace, async () => new Response("Not Found", { status: 404 }));
    expect(
      await screen.findByRole("button", { name: "Reintentar" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("No encontrado")).not.toBeInTheDocument();
  });

  it("sin conexión no dice que es falso: ofrece reintentar", async () => {
    let falla = true;
    const atender = entorno.como(null).atender;
    abrir(enlace, (solicitud) =>
      falla ? Promise.reject(new Error("sin red")) : atender(solicitud),
    );
    const reintentar = await screen.findByRole("button", {
      name: "Reintentar",
    });
    expect(screen.queryByText("No encontrado")).not.toBeInTheDocument();
    falla = false;
    reintentar.click();
    expect(await screen.findByText("✓ Certificado válido")).toBeInTheDocument();
  });
});
