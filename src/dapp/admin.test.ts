/** Reglas del panel que no estaban en `panel-admin.test.ts`. */
import { describe, expect, it } from "vitest";
import {
  activity,
  type Activity,
  canActivate,
  inRange,
  metrics,
  type Payment,
  paymentOptions,
  type Platform,
  type Prices,
} from "./admin";

/** Bolivia está en UTC−4 todo el año. */
const LAST_SECOND = "2026-10-07T03:59:59.999Z"; // 6/10, 23:59:59 en Bolivia
const NEXT_DAY = "2026-10-07T04:00:00.000Z"; // 7/10, 00:00 en Bolivia
const FIRST_SECOND = "2026-10-06T04:00:00.000Z"; // 6/10, 00:00 en Bolivia
const DAY_BEFORE = "2026-10-06T03:59:59.999Z"; // 5/10, 23:59:59 en Bolivia
const ON_THE_6TH = { from: "2026-10-06", to: "2026-10-06" };

const EMPTY: Activity = {
  payments: [],
  absences: [],
  enrollments: [],
  certificates: 0,
};
const payment = (overrides: Partial<Payment> = {}): Payment => ({
  paidAt: "2026-10-06T15:00:00.000Z",
  currency: "BOB",
  amount: 10000,
  releases: [],
  refunded: 0,
  ...overrides,
});

describe("CP-N-20: filtrar por fechas", () => {
  it("los dos extremos cuentan completos, en la hora de Bolivia", () => {
    const on = (date: string) => inRange(date, "2026-10-06", "2026-10-06");
    expect(on(DAY_BEFORE)).toBe(false);
    expect(on(FIRST_SECOND)).toBe(true);
    expect(on(LAST_SECOND)).toBe(true);
    expect(on(NEXT_DAY)).toBe(false);
  });

  it("un extremo vacío no limita", () => {
    expect(inRange(DAY_BEFORE, null, null)).toBe(true);
    expect(inRange(DAY_BEFORE, "2026-10-06", null)).toBe(false);
    expect(inRange(NEXT_DAY, "2026-10-06", null)).toBe(true);
    expect(inRange(NEXT_DAY, null, "2026-10-06")).toBe(false);
    expect(inRange(DAY_BEFORE, null, "2026-10-06")).toBe(true);
  });

  it("una fecha mal escrita es un error", () => {
    expect(() => inRange("no-es-fecha", null, null)).toThrow(/no es válida/);
    expect(() => inRange(FIRST_SECOND, "2026-13-01", null)).toThrow(
      /no es válida/,
    );
    expect(() => inRange(FIRST_SECOND, null, "2026-02-31")).toThrow(
      /no es válida/,
    );
    expect(() => inRange(FIRST_SECOND, "06-10-2026", null)).toThrow(
      /no es válida/,
    );
  });

  it("las sesiones dadas cuentan el día en que se iniciaron; lo demás no cambia", () => {
    const given = (startedAt: string) =>
      ({ studentId: "ana", status: "released", startedAt }) as const;
    const data: Platform = {
      psychologists: [{ status: "activa" }],
      students: [{ id: "ana", check: "terminado" }],
      sessions: [DAY_BEFORE, FIRST_SECOND, LAST_SECOND, NEXT_DAY].map(given),
      enrollments: [{ studentId: "ana", status: "en curso" }],
    };
    expect(metrics(data).sessionsGiven).toBe(4);
    expect(metrics(data, ON_THE_6TH)).toEqual({
      ...metrics(data),
      sessionsGiven: 2,
    });
  });

  it("los pagos y las faltas cuentan solo los del rango", () => {
    const data: Activity = {
      ...EMPTY,
      payments: [
        payment({ paidAt: DAY_BEFORE, amount: 1 }),
        payment({ paidAt: LAST_SECOND, amount: 20 }),
        payment({ paidAt: NEXT_DAY, amount: 300 }),
      ],
      absences: [DAY_BEFORE, FIRST_SECOND, LAST_SECOND, NEXT_DAY],
    };
    expect(activity(data, ON_THE_6TH)).toMatchObject({
      money: { BOB: { held: 20, released: 0 } },
      absences: 2,
    });
    // El pago de las 23:59 no pasa al día siguiente.
    expect(
      activity(data, { from: "2026-10-07", to: "2026-10-07" }).money.BOB.held,
    ).toBe(300);
  });

  it("lo liberado cuenta el día en que se liberó; lo protegido, el del pago", () => {
    const data: Activity = {
      ...EMPTY,
      payments: [
        payment({
          paidAt: "2026-10-15T16:00:00.000Z",
          amount: 10000,
          releases: [{ at: "2026-11-15T16:00:00.000Z", amount: 4000 }],
        }),
      ],
    };
    expect(
      activity(data, { from: "2026-10-01", to: "2026-10-31" }).money.BOB,
    ).toEqual({ held: 6000, released: 0 });
    expect(
      activity(data, { from: "2026-11-01", to: "2026-11-30" }).money.BOB,
    ).toEqual({ held: 0, released: 4000 });
    expect(activity(data).money.BOB).toEqual({ held: 6000, released: 4000 });
  });
});

describe("CP-N-21: dinero, faltas y módulos", () => {
  it("100 Bs y 15000 ARS salen como dos montos separados", () => {
    const payments = [
      payment({ amount: 10000 }),
      payment({ currency: "ARS", amount: 1500000 }),
    ];
    expect(activity({ ...EMPTY, payments }).money).toEqual({
      BOB: { held: 10000, released: 0 },
      ARS: { held: 1500000, released: 0 },
    });
  });

  it("reparte cada pago entre protegido y liberado, sin lo devuelto", () => {
    const elMismoDia = "2026-10-06T15:00:00.000Z";
    const soltar = (amount: number) => [{ at: elMismoDia, amount }];
    const payments = [
      payment({ amount: 50000, releases: soltar(20000) }), // módulo: 2 de 5
      payment({ releases: soltar(10000) }),
      payment({ refunded: 10000 }),
      payment({ amount: 7000, releases: soltar(2000), refunded: 1000 }),
      payment({ paidAt: null }), // no llegó a pagar
    ];
    expect(activity({ ...EMPTY, payments }).money.BOB).toEqual({
      held: 30000 + 4000,
      released: 20000 + 10000 + 2000,
    });
  });

  it("cuenta faltas, módulos abandonados y certificados", () => {
    expect(
      activity({
        ...EMPTY,
        absences: [FIRST_SECOND, NEXT_DAY],
        enrollments: [
          { studentId: "ana", status: "abandonado" },
          { studentId: "ana", status: "abandonado" },
          { studentId: "beto", status: "en curso" },
          { studentId: "caro", status: "terminado" },
        ],
        certificates: 5,
      }),
    ).toMatchObject({ absences: 2, abandonedModules: 2, certificates: 5 });
  });

  it("sin actividad muestra ceros en las dos monedas", () => {
    expect(activity(EMPTY)).toEqual({
      money: {
        BOB: { held: 0, released: 0 },
        ARS: { held: 0, released: 0 },
      },
      absences: 0,
      abandonedModules: 0,
      certificates: 0,
    });
  });
});

describe("Monedas sin un precio válido", () => {
  it.each([null, 0, -1, NaN])("con precio %s no se activa ni se cobra", (n) => {
    const prices: Prices = {
      BOB: { active: true, price: n },
      ARS: { active: false, price: 15000 },
    };
    expect(canActivate(prices, "BOB")).toBe(false);
    expect(paymentOptions(prices)).toEqual([]);
  });
});
