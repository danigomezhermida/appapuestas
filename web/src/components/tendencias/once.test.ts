import { describe, expect, it } from "vitest";
import { badgeOnce, esTitularHabitual } from "./once";

describe("badgeOnce", () => {
  it("titular oficial y previsto", () => {
    expect(badgeOnce("oficial", "oficial", true).texto).toBe("Once oficial");
    expect(badgeOnce("previsto", "previsto", true).texto).toBe("Previsto");
  });
  it("suplente: oficial → Suplente; previsto → Duda", () => {
    expect(badgeOnce("suplente", "oficial", true)).toMatchObject({ texto: "Suplente", variante: "suplente" });
    expect(badgeOnce("suplente", "previsto", false)).toMatchObject({ texto: "Duda", variante: "duda" });
  });
  it("fuera del once previsto: Duda sólo si es titular habitual", () => {
    expect(badgeOnce(null, "previsto", true).texto).toBe("Duda");
    expect(badgeOnce(null, "previsto", false).texto).toBe("No previsto");
    expect(badgeOnce(null, "ninguno", true).texto).toBe("Sin once");
  });
  it("titular habitual: ≥ 60 % con al menos 3 partidos", () => {
    expect(esTitularHabitual(6, 10)).toBe(true);
    expect(esTitularHabitual(5, 10)).toBe(false);
    expect(esTitularHabitual(2, 2)).toBe(false);
    expect(esTitularHabitual(null, 10)).toBe(false);
  });
});
