import type { Db } from "../../servidor/comun/db.ts";

/** Ids fijos e inventados, para que cada prueba sepa qué buscar. */
export const SEMILLAS = {
  profesionalId: "00000000-0000-4000-8000-0000000000a1",
  otraProfesionalId: "00000000-0000-4000-8000-0000000000a2",
  codigo: "00000000-0000-4000-8000-0000000000b1",
  sesionId: "00000000-0000-4000-8000-0000000000d1",
  notaId: "00000000-0000-4000-8000-0000000000c0",
  enlaceId: "00000000-0000-4000-8000-0000000000e1",
} as const;
export type Semillas = typeof SEMILLAS;

/**
 * Llena la base de pacientes con datos inventados: dos profesionales, un
 * builder asignado a la primera, su check, un enlace, una prueba pendiente y
 * una nota. Todo en una transacción.
 */
export async function sembrar(db: Db): Promise<Semillas> {
  const s = SEMILLAS;
  await db.transaccion(async (tx) => {
    await tx.consultar(
      `insert into profesionales (id, correo, estado) values
         ($1, 'profesional1@ejemplo.com', 'activa'),
         ($2, 'profesional2@ejemplo.com', 'activa')`,
      [s.profesionalId, s.otraProfesionalId],
    );
    await tx.consultar(
      `insert into asignaciones (codigo, profesional_id, desde)
       values ($1, $2, '2026-12-01T12:00:00Z')`,
      [s.codigo, s.profesionalId],
    );
    await tx.consultar(
      `insert into checks (codigo, version, respuestas, resultado, completado_en)
       values ($1, 'v1', $2, $3, '2026-12-02T12:00:00Z')`,
      [s.codigo, [3, 4, 2, 5, 3, 4, 1, 2, 3, 4], { capa: "runtime" }],
    );
    await tx.consultar(
      `insert into enlaces (id, codigo, profesional_id, huella, creado_en, vence_en)
       values ($1, $2, $3, 'huella-de-ejemplo', '2026-12-17T12:00:00Z',
               '2026-12-18T12:00:00Z')`,
      [s.enlaceId, s.codigo, s.profesionalId],
    );
    await tx.consultar(
      `insert into pruebas (codigo, prueba, estado) values ($1, 'bessi', 'pendiente')`,
      [s.codigo],
    );
    await tx.consultar(
      `insert into notas (id, codigo, profesional_id, sesion_id, creada_en)
       values ($1, $2, $3, $4, '2026-12-17T12:00:00Z')`,
      [s.notaId, s.codigo, s.profesionalId, s.sesionId],
    );
    await tx.consultar(
      `insert into versiones_nota (nota_id, numero, texto, creada_en)
       values ($1, 1, 'Primera nota de prueba.', '2026-12-17T12:00:00Z')`,
      [s.notaId],
    );
  });
  return s;
}
