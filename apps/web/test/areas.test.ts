import { describe, expect, it } from "vitest";
import { normalizeAreas, USER_AREAS } from "@evolvix/db";
import { areaAllowed, areaOf, NAV } from "../lib/nav";

describe("permisos por área del menú", () => {
  it("las áreas de los usuarios son los grupos del menú", () => {
    expect(NAV.map((g) => g.label)).toEqual([...USER_AREAS]);
    expect(normalizeAreas(["Sistema", "x", "Mando", "Mando"])).toEqual(["Mando", "Sistema"]);
  });

  it("cada ruta cae en su área (sub-salas y detalles incluidos)", () => {
    expect(areaOf("/")).toBe("Mando");
    expect(areaOf("/director/tienda")).toBe("Proyecto");
    expect(areaOf("/nichos/abc")).toBe("Operación");
    expect(areaOf("/evaluaciones/123")).toBe("Operación");
    expect(areaOf("/claves")).toBe("Sistema");
    expect(areaOf("/acceso")).toBeNull();
  });

  it("sin áreas o propietario: todo; con áreas: solo las suyas", () => {
    expect(areaAllowed("/claves", "OPERATOR", [])).toBe(true);
    expect(areaAllowed("/claves", "OWNER", ["Mando"])).toBe(true);
    expect(areaAllowed("/director", "OPERATOR", ["Mando", "Proyecto"])).toBe(true);
    expect(areaAllowed("/escaner", "OPERATOR", ["Mando", "Proyecto"])).toBe(false);
    expect(areaAllowed("/acceso", "VIEWER", ["Mando"])).toBe(true);
  });
});
