import {
  buildXlsxFromAoA,
  buildXlsxFromObjects,
  readSpreadsheetBuffer,
} from "../core/utils/excel";
import { ImportBatchModel } from "../modules/imports/importBatch.model";

describe("Task B — ExcelJS replacement & ImportBatch.rowErrors", () => {
  it("generates and parses an XLSX template from AoA rows identically to legacy xlsx", async () => {
    const buf = await buildXlsxFromAoA(
      [
        ["name", "email", "rollNo", "branch", "batch", "semester"],
        ["Rahul Kumar", "rahul@example.com", "25ECE001", "ECE", "2k25-29", 1],
        ["Priya Singh", "priya@example.com", "25ECE002", "ECE", "2k25-29", 1],
      ],
      "Students"
    );
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.length).toBeGreaterThan(100);

    const parsed = await readSpreadsheetBuffer(buf, "students.xlsx");
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      name: "Rahul Kumar",
      email: "rahul@example.com",
      rollNo: "25ECE001",
      semester: 1,
    });
  });

  it("generates and parses an XLSX export from object rows", async () => {
    const buf = await buildXlsxFromObjects(
      [{ Roll: "25CSE001", Name: "Alice", Overall: "90%" }],
      "Attendance"
    );
    const parsed = await readSpreadsheetBuffer(buf, "attendance.xlsx");
    expect(parsed).toEqual([{ Roll: "25CSE001", Name: "Alice", Overall: "90%" }]);
  });

  it("parses CSV buffers cleanly", async () => {
    const csv = Buffer.from("name,email,rollNo\nAsha,asha@demo.edu,25CSE010\n", "utf8");
    const parsed = await readSpreadsheetBuffer(csv, "students.csv");
    expect(parsed).toEqual([{ name: "Asha", email: "asha@demo.edu", rollNo: "25CSE010" }]);
  });

  it("uses rowErrors instead of reserved errors pathname on ImportBatch schema", () => {
    expect(ImportBatchModel.schema.path("rowErrors")).toBeDefined();
    expect(ImportBatchModel.schema.path("errors")).toBeUndefined();
  });
});
