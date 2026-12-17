import { cleanup, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ANA,
  MARKED,
  MODULE,
  NOW,
  booking,
  button,
  openApp,
  seedAccount,
  seedClaim,
  seedReleased,
  session,
  setModule,
} from "./preparar";
import { saveBooking } from "../bookings";
import { SESSIONS_PER_MODULE } from "../config";
import { credentialId, firstName, saveClaim, saveName } from "../profile";
import { CredentialView } from "../screens/Credential";
import type { CertificadoGuardado } from "../datos/certificados";

/** El certificado ya tiene su página pública, como cuando lo emite el servidor. */
function conVerificacion() {
  const conEnlace: CertificadoGuardado = {
    wallet: ANA,
    moduleId: MODULE.id,
    holder: "Ana Rojas",
    claimedAt: NOW.toISOString(),
    id: "FSH-2026-000123",
    codigo: "codigo-secreto",
  };
  saveClaim(conEnlace);
}

describe("9 · Recibir el certificado", () => {
  beforeEach(seedAccount);

  it("CP-J-03: al terminar las 5 sesiones reclama su certificado con sus datos", async () => {
    seedReleased(SESSIONS_PER_MODULE);
    const user = openApp("#/credenciales");
    await user.click(button(/Lista para reclamar/));
    await user.click(button("Reclama tu credencial"));
    const credential = screen.getByRole("img", {
      name: /Credencial de Regulación de la autoconfianza/,
    });
    for (const text of [
      "Ana Rojas",
      "Regulación de la autoconfianza",
      "Firewall",
      "Jueves 1 oct 2026",
      "Shirley Ali",
      "FSH-CRED-RC-",
    ])
      expect(credential).toHaveTextContent(text);
  });

  it("CP-J-04: con 4 de 5 sesiones no hay certificado, ni con la dirección directa", () => {
    seedReleased(SESSIONS_PER_MODULE - 1);
    for (const page of ["reclamar", "credencial"]) {
      openApp(`#/${page}/${MODULE.id}`);
      expect(
        screen.getByText(/Completa las sesiones del módulo/),
      ).toBeInTheDocument();
      cleanup();
    }
    openApp("#/credenciales");
    expect(screen.getByText(/Aún no tienes credenciales/)).toBeInTheDocument();
  });

  it("CP-J-05: compartir copia el texto con el enlace de verificación", async () => {
    seedClaim();
    conVerificacion();
    const user = openApp(`#/credencial/${MODULE.id}`);
    await user.click(button("Compartir credencial"));
    expect(await screen.findByText("Enlace copiado")).toBeInTheDocument();
    const copied = await navigator.clipboard.readText();
    expect(copied).toContain("Completé Regulación de la autoconfianza");
    expect(copied).toContain(
      `${window.location.origin}/verificar/FSH-2026-000123?c=codigo-secreto`,
    );
  });

  it("CP-J-05: sin página de verificación comparte solo el texto", async () => {
    seedClaim();
    const user = openApp(`#/credencial/${MODULE.id}`);
    await user.click(button("Compartir credencial"));
    expect(await screen.findByText("Texto copiado")).toBeInTheDocument();
    const copied = await navigator.clipboard.readText();
    expect(copied).toContain("Completé Regulación de la autoconfianza");
    expect(copied).not.toMatch(/https?:|h-release/);
  });

  it("CP-J-09: una sesión sin respuesta en 48 h cuenta para el certificado", () => {
    seedReleased(SESSIONS_PER_MODULE - 1);
    // La psicóloga la marcó y el pago se liberó solo: no hay firma del alumno.
    saveBooking(session(SESSIONS_PER_MODULE, "released", MARKED));
    vi.setSystemTime(new Date("2026-10-08T23:03:00.000Z")); // 48 h 1 min
    openApp(`#/reclamar/${MODULE.id}`);
    expect(button("Reclama tu credencial")).toBeInTheDocument();
  });

  it("CP-J-08: un módulo de 3 sesiones termina en la tercera", () => {
    setModule({ sessions: 3 });
    seedReleased(3);
    openApp(`#/agendar/${MODULE.id}`);
    expect(button("Ver mi credencial")).toBeInTheDocument();
  });

  it("CP-J-08: un módulo de 8 sesiones no termina en la quinta", () => {
    setModule({ sessions: 8 });
    seedReleased(5);
    openApp(`#/agendar/${MODULE.id}`);
    expect(screen.getByText("Agenda tu sesión 6")).toBeInTheDocument();
  });

  it("CP-K-03: cambiar el nombre no altera un certificado ya emitido", () => {
    seedClaim();
    saveName(ANA, "Lucía Paz");
    openApp(`#/credencial/${MODULE.id}`);
    expect(screen.getByText("Ana Rojas")).toBeInTheDocument();
    expect(screen.queryByText("Lucía Paz")).toBeNull();
  });
});

describe("identificación", () => {
  it("derives a readable credential id and the first name", () => {
    expect(credentialId(MODULE.id, booking())).toBe("FSH-CRED-RC-123456");
    expect(firstName("Camila Rojas")).toBe("Camila");
  });
});

describe("pantallas", () => {
  it("CP-J-03: renders the credential with skill, layer and verifiable record", () => {
    render(
      <CredentialView
        module={MODULE}
        certificado={{
          moduloId: MODULE.id,
          id: "FSH-2026-000123",
          nombre: "Camila Rojas",
          emitidoEn: "2026-11-03T12:00:00.000Z",
          anulado: false,
          enlace: null,
        }}
        onExplore={vi.fn()}
      />,
    );
    expect(screen.getByText("Camila Rojas")).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: /Credencial de Regulación de la autoconfianza, capa Firewall \(Resiliencia emocional\)/,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Certificado verificable")).toBeInTheDocument();
    expect(screen.getByText("Verificado")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/blockchain|stellar/i);
  });
});
