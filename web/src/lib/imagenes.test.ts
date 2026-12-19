import { describe, expect, it } from "vitest";
import { urlImagenPermitida } from "./imagenes";

describe("urlImagenPermitida", () => {
  it("sólo https de hosts permitidos; el resto, null (se usa el escudo/avatar generado)", () => {
    expect(urlImagenPermitida("https://images.fotmob.com/image_resources/logo/teamlogo/8633.png")).toBe(
      "https://images.fotmob.com/image_resources/logo/teamlogo/8633.png",
    );
    expect(urlImagenPermitida("http://images.fotmob.com/x.png")).toBeNull();
    expect(urlImagenPermitida("https://images.fotmob.com.evil.example/x.png")).toBeNull();
    expect(urlImagenPermitida("https://evil.example/images.fotmob.com/x.png")).toBeNull();
    expect(urlImagenPermitida("javascript:alert(1)")).toBeNull();
    expect(urlImagenPermitida("no es url")).toBeNull();
    expect(urlImagenPermitida(null)).toBeNull();
    expect(urlImagenPermitida("")).toBeNull();
  });
});
