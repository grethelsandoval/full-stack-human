import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ANA,
  MODULE,
  NOW,
  button,
  noButton,
  openApp,
  seedAccount,
  seedClaim,
  seedReleased,
} from "../flujo/preparar";
import { loadClaims, saveClaim } from "../profile";
import type { CertificadoGuardado } from "../datos/certificados";

function guardar(cambios: Partial<CertificadoGuardado> = {}) {
  const certificado: CertificadoGuardado = {
    wallet: ANA,
    moduleId: MODULE.id,
    holder: "Ana Rojas",
    claimedAt: NOW.toISOString(),
    id: "FSH-2026-000123",
    codigo: "codigo-secreto",
    ...cambios,
  };
  saveClaim(certificado);
}

const tarjeta = (modulo: string) =>
  screen.getByRole("listitem", { name: modulo });

describe("Mis certificados", () => {
  beforeEach(seedAccount);

  it("muestra el avance de cada módulo empezado y cuántas sesiones faltan", () => {
    seedReleased(2);
    openApp("#/credenciales");
    expect(
      screen.getByRole("heading", { level: 1, name: "Mis certificados" }),
    ).toBeInTheDocument();
    const item = tarjeta(MODULE.skill);
    expect(item).toHaveTextContent("2 de 5 sesiones confirmadas. Te faltan 3.");
    expect(within(item).queryByRole("button")).toBeNull();
  });

  it("un módulo completo queda listo para reclamar; uno creado se abre", async () => {
    seedReleased(5);
    const user = openApp("#/credenciales");
    expect(tarjeta(MODULE.skill)).toHaveTextContent(
      "5 de 5 sesiones confirmadas.",
    );
    await user.click(button(/Lista para reclamar/));
    await user.click(button("Reclama tu credencial"));
    expect(loadClaims(ANA)).toHaveLength(1);
    await user.click(
      within(
        screen.getByRole("navigation", { name: "Menú de la app" }),
      ).getByRole("button", { name: "Certificados" }),
    );
    await user.click(
      within(tarjeta(MODULE.skill)).getByRole("button", {
        name: "Ver certificado",
      }),
    );
    expect(screen.getByText("Ana Rojas")).toBeInTheDocument();
  });

  it("con sesiones pendientes dice cuántas faltan y no deja reclamar", () => {
    seedReleased(4);
    openApp(`#/reclamar/${MODULE.id}`);
    expect(
      screen.getByRole("heading", {
        name: "Te falta 1 sesión para tu certificado",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Llevas 4 de 5 en Regulación de la autoconfianza/),
    ).toBeInTheDocument();
    noButton("Reclama tu credencial");
    expect(button("Ver mi módulo")).toBeInTheDocument();
  });

  it("reclamar otra vez muestra el mismo certificado, sin crear otro", () => {
    seedClaim();
    openApp(`#/reclamar/${MODULE.id}`);
    noButton("Reclama tu credencial");
    expect(screen.getByText("Ana Rojas")).toBeInTheDocument();
    expect(loadClaims(ANA)).toHaveLength(1);
  });

  it("con página de verificación ofrece LinkedIn y copiar el link", async () => {
    seedReleased(5);
    guardar();
    const user = openApp(`#/credencial/${MODULE.id}`);
    const enlace = `${window.location.origin}/verificar/FSH-2026-000123?c=codigo-secreto`;
    expect(
      screen.getByRole("link", { name: /Compartir en LinkedIn/ }),
    ).toHaveAttribute(
      "href",
      `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(enlace)}`,
    );
    await user.click(button("Copiar link"));
    expect(await navigator.clipboard.readText()).toBe(enlace);
    expect(
      await screen.findByText(
        "Link copiado. Quien lo abra verá la página pública de verificación.",
      ),
    ).toBeInTheDocument();
  });

  it("sin página de verificación no muestra LinkedIn ni el link", () => {
    seedClaim();
    openApp(`#/credencial/${MODULE.id}`);
    expect(screen.queryByRole("link", { name: /LinkedIn/ })).toBeNull();
    noButton("Copiar link");
    expect(button("Compartir credencial")).toBeInTheDocument();
  });

  it("descargar en PDF abre la impresión", async () => {
    const imprimir = vi.spyOn(window, "print").mockImplementation(() => {});
    seedClaim();
    const user = openApp(`#/credencial/${MODULE.id}`);
    await user.click(button("Descargar PDF"));
    expect(imprimir).toHaveBeenCalledOnce();
    imprimir.mockRestore();
  });

  it("un certificado anulado dice que ya no es válido y no se puede compartir", () => {
    seedReleased(5);
    guardar({ anulado: true });
    openApp(`#/credencial/${MODULE.id}`);
    expect(
      screen.getByText("Este certificado ya no es válido"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Verificado")).toBeNull();
    noButton("Compartir credencial");
    noButton("Copiar link");
    noButton("Descargar PDF");
    expect(screen.queryByRole("link", { name: /LinkedIn/ })).toBeNull();
  });

  it("en la lista, un certificado anulado lo dice con texto", () => {
    seedReleased(5);
    guardar({ anulado: true });
    openApp("#/credenciales");
    expect(tarjeta(MODULE.skill)).toHaveTextContent("Anulado");
  });
});
