import { describe, expect, it } from "vitest";
import { toAmount } from "@/lib/api/treatments";
import { formatDate, formatPatientName, initials, toDateInput } from "@/lib/format";

describe("formatPatientName", () => {
  it("keeps accented characters intact", () => {
    // 609 patients carry these. Any normalisation here corrupts a medical record.
    expect(
      formatPatientName({ firstname: "Maria", lastname: "Lepaña" }),
    ).toBe("Lepaña, Maria");
    expect(formatPatientName({ firstname: "Jose", lastname: "Daños" })).toBe(
      "Daños, Jose",
    );
    expect(formatPatientName({ firstname: "Ana", lastname: "Acuña" })).toBe(
      "Acuña, Ana",
    );
  });

  it("includes the middle name when present", () => {
    expect(
      formatPatientName({
        firstname: "Juan",
        middlename: "Santos",
        lastname: "Cruz",
      }),
    ).toBe("Cruz, Juan Santos");
  });

  it("falls back when parts are missing", () => {
    expect(formatPatientName({ firstname: "Juan" })).toBe("Juan");
    expect(formatPatientName({ lastname: "Cruz" })).toBe("Cruz");
    expect(formatPatientName({})).toBe("Unnamed patient");
  });

  it("builds initials from accented names without mangling them", () => {
    expect(initials({ firstname: "ángel", lastname: "daños" })).toBe("ÁD");
  });
});

describe("toAmount", () => {
  it("parses the strings mysql2 returns for DECIMAL columns", () => {
    // Reading these as numbers directly is how a ledger total becomes NaN.
    expect(toAmount("1500.00")).toBe(1500);
    expect(toAmount("-30000.50")).toBe(-30000.5);
    expect(toAmount(2500)).toBe(2500);
  });

  it("treats missing and unparseable values as zero", () => {
    expect(toAmount(null)).toBe(0);
    expect(toAmount(undefined)).toBe(0);
    expect(toAmount("")).toBe(0);
  });
});

describe("date handling", () => {
  it("renders a dash for the legacy zero-dates migrated to NULL", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate("")).toBe("—");
    expect(formatDate("not a date")).toBe("—");
  });

  it("produces a local yyyy-mm-dd for date inputs", () => {
    expect(toDateInput(new Date(2026, 7, 9))).toBe("2026-08-09");
    expect(toDateInput(null)).toBe("");
  });
});
