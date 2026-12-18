import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { crearEntorno, profesional, type Entorno } from "../../pruebas/entorno.ts";
import { SEMILLAS } from "../../pruebas/semillas.ts";
import { Notas } from "./notas";

const P1 = profesional(SEMILLAS.profesionalId, "profesional1@ejemplo.com");
const P2 = profesional(SEMILLAS.otraProfesionalId, "profesional2@ejemplo.com");
const SESION_2 = "Sesión 2 de 5";
const SESION_1 = "Sesión 1 de 5";
const OTRA_SESION = "00000000-0000-4000-8000-0000000000d2";

const sesiones = [
  { id: SEMILLAS.sesionId, etiqueta: SESION_2 },
  { id: OTRA_SESION, etiqueta: SESION_1 },
];

async function preparar(): Promise<Entorno> {
  const entorno = await crearEntorno({
    identidad: P1,
    ahora: "2026-12-17T12:00:00Z",
  });
  await entorno.contexto.db.consultar(
    `insert into profesionales (id, correo, estado) values
       ($1, 'profesional1@ejemplo.com', 'activa'),
       ($2, 'profesional2@ejemplo.com', 'activa')`,
    [SEMILLAS.profesionalId, SEMILLAS.otraProfesionalId],
  );
  await entorno.contexto.db.consultar(
    `insert into asignaciones (codigo, profesional_id) values ($1, $2), ($1, $3)`,
    [SEMILLAS.codigo, SEMILLAS.profesionalId, SEMILLAS.otraProfesionalId],
  );
  return entorno;
}

function instalar(entorno: Entorno) {
  let actual = entorno;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const cruda = input instanceof Request ? input.url : String(input);
      const solicitud = new Request(
        new URL(cruda, window.location.origin),
        input instanceof Request && init === undefined ? input : init,
      );
      return actual.atender(solicitud);
    }),
  );
  return {
    verComo(quien: typeof P1) {
      actual = entorno.como(quien);
    },
  };
}

function mostrar(entorno: Entorno, lista = sesiones) {
  const vista = instalar(entorno);
  const pintado = render(<Notas codigo={SEMILLAS.codigo} sesiones={lista} />);
  return { ...vista, ...pintado };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe("mis notas", () => {
  it("CP-Q-10 · Escribir una nota", async () => {
    const user = userEvent.setup();
    const entorno = await preparar();
    mostrar(entorno);

    await user.click(
      await screen.findByRole("button", { name: "Escribir una nota" }),
    );
    await user.selectOptions(screen.getByLabelText("Sesión"), SEMILLAS.sesionId);
    await user.type(
      screen.getByLabelText("Tu nota"),
      "Trabajamos el objetivo de la semana.",
    );
    await user.click(screen.getByRole("button", { name: "Guardar nota" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Nota guardada.");
    expect(
      screen.getByRole("heading", { name: SESION_2 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: SESION_1 })).not.toBeInTheDocument();
    const meta = screen.getByText(/profesional1@ejemplo.com/);
    expect(meta).toHaveTextContent(/17 de diciembre/);
    expect(
      screen.getByText("Trabajamos el objetivo de la semana."),
    ).toBeInTheDocument();

    const [fila] = await entorno.contexto.db.consultar<{
      profesional_id: string;
      sesion_id: string;
      creada_en: Date | string;
      texto: string;
    }>(
      `select n.profesional_id, n.sesion_id, n.creada_en, v.texto
         from notas n
         join versiones_nota v on v.nota_id = n.id`,
    );
    expect(fila.profesional_id).toBe(SEMILLAS.profesionalId);
    expect(fila.sesion_id).toBe(SEMILLAS.sesionId);
    expect(new Date(fila.creada_en).toISOString()).toBe(
      "2026-12-17T12:00:00.000Z",
    );
    expect(fila.texto).toBe("Trabajamos el objetivo de la semana.");
  });

  it("CP-Q-11 · Corregir una nota", async () => {
    const user = userEvent.setup();
    const entorno = await preparar();
    const creada = await entorno.pedir(
      "POST",
      `/api/carpetas/${SEMILLAS.codigo}/notas`,
      { sesion_id: SEMILLAS.sesionId, texto: "Texto original." },
    );
    expect(creada.estado).toBe(200);
    const vista = mostrar(entorno, [
      { id: SEMILLAS.sesionId, etiqueta: SESION_2 },
    ]);

    await user.click(await screen.findByRole("button", { name: "Corregir" }));
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "La versión anterior se conserva.",
    );
    const campo = screen.getByLabelText("Tu nota");
    await user.clear(campo);
    await user.type(campo, "Texto corregido.");
    await user.click(screen.getByRole("button", { name: "Guardar nota" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Nota corregida. La versión anterior se conserva.",
    );
    const nota = screen.getByRole("article");
    expect(nota).toHaveTextContent("Texto corregido.");
    expect(nota).toHaveTextContent("Versión anterior:");
    expect(nota).toHaveTextContent("Texto original.");
    const versiones = await entorno.contexto.db.consultar<{
      numero: number;
      texto: string;
    }>("select numero, texto from versiones_nota order by numero");
    expect(versiones).toEqual([
      { numero: 1, texto: "Texto original." },
      { numero: 2, texto: "Texto corregido." },
    ]);

    vista.unmount();
    vista.verComo(P2);
    render(
      <Notas
        codigo={SEMILLAS.codigo}
        sesiones={[{ id: SEMILLAS.sesionId, etiqueta: SESION_2 }]}
      />,
    );
    expect(
      await screen.findByText("Todavía no escribiste notas."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Texto corregido.")).not.toBeInTheDocument();
    expect(screen.queryByText("Texto original.")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Corregir" }),
    ).not.toBeInTheDocument();
    const rechazo = await entorno.como(P2).pedir(
      "POST",
      `/api/notas/${creada.cuerpo.nota.id}`,
      { texto: "Cambio ajeno.", numero: 2 },
    );
    expect(rechazo.estado).toBe(404);
    expect(
      await entorno.contexto.db.consultar(
        "select texto from versiones_nota order by numero",
      ),
    ).toEqual([
      { texto: "Texto original." },
      { texto: "Texto corregido." },
    ]);
  });

  it("una nota con <script> se ve como texto", async () => {
    const user = userEvent.setup();
    const entorno = await preparar();
    instalar(entorno);
    const { container } = render(
      <Notas
        codigo={SEMILLAS.codigo}
        sesiones={[{ id: SEMILLAS.sesionId, etiqueta: SESION_2 }]}
      />,
    );

    await user.click(
      await screen.findByRole("button", { name: "Escribir una nota" }),
    );
    await user.type(
      screen.getByLabelText("Tu nota"),
      "<script>alert(1)</script>",
    );
    await user.click(screen.getByRole("button", { name: "Guardar nota" }));

    const nota = await screen.findByRole("article");
    expect(nota).toHaveTextContent("<script>alert(1)</script>");
    expect(nota.querySelector("script")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
  });

  it("salir con cambios sin guardar pide confirmación y no deja borrador", async () => {
    const user = userEvent.setup();
    const entorno = await preparar();
    mostrar(entorno, [{ id: SEMILLAS.sesionId, etiqueta: SESION_2 }]);
    await user.click(
      await screen.findByRole("button", { name: "Escribir una nota" }),
    );
    await user.type(screen.getByLabelText("Tu nota"), "sin guardar");

    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    const salida = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(salida);
    expect(salida.defaultPrevented).toBe(true);

    vi.spyOn(window, "confirm").mockReturnValue(false);
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(window.confirm).toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(
      await entorno.contexto.db.consultar("select 1 from notas"),
    ).toEqual([]);
  });

  it("si la nota cambió en otra pestaña, avisa y no guarda", async () => {
    const user = userEvent.setup();
    const entorno = await preparar();
    const creada = await entorno.pedir(
      "POST",
      `/api/carpetas/${SEMILLAS.codigo}/notas`,
      { sesion_id: SEMILLAS.sesionId, texto: "En la carpeta." },
    );
    mostrar(entorno, [{ id: SEMILLAS.sesionId, etiqueta: SESION_2 }]);
    await user.click(await screen.findByRole("button", { name: "Corregir" }));
    const campo = screen.getByLabelText("Tu nota");
    await user.clear(campo);
    await user.type(campo, "desde esta pestaña");
    expect(
      (
        await entorno.pedir("POST", `/api/notas/${creada.cuerpo.nota.id}`, {
          texto: "desde la otra pestaña",
          numero: 1,
        })
      ).estado,
    ).toBe(200);

    await user.click(screen.getByRole("button", { name: "Guardar nota" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Esto cambió mientras lo veías",
    );
    expect(screen.getByLabelText("Tu nota")).toHaveValue("desde esta pestaña");
    await waitFor(() => {
      expect(screen.getByRole("article")).toHaveTextContent(
        "desde la otra pestaña",
      );
    });
    const textos = await entorno.contexto.db.consultar<{ texto: string }>(
      "select texto from versiones_nota order by numero",
    );
    expect(textos.map((fila) => fila.texto)).toEqual([
      "En la carpeta.",
      "desde la otra pestaña",
    ]);
  });
});
