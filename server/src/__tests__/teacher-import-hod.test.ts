import jwt from "jsonwebtoken";
import request from "supertest";
import { resetEnvCache, validateEnv } from "../core/env";
import { createApp } from "../app";
import { buildXlsxFromAoA, readSpreadsheetBuffer } from "../core/utils/excel";
import { DepartmentModel } from "../modules/academics/models";
import { ImportBatchModel } from "../modules/imports/importBatch.model";
import { AuthTokenModel } from "../modules/auth/authToken.model";
import { CollegeModel } from "../modules/colleges/college.model";
import * as auditService from "../modules/audit/audit.service";
import * as mail from "../core/mail";

const User = require("../../models/User");

const COLLEGE_ID = "507f1f77bcf86cd799439011";
const DEPT_CSE_ID = "507f1f77bcf86cd799439021";
const DEPT_ECE_ID = "507f1f77bcf86cd799439022";
const HOD_CSE_ID = "507f1f77bcf86cd799439031";
const HOD_ECE_ID = "507f1f77bcf86cd799439032";
const HOD_NODEPT_ID = "507f1f77bcf86cd799439033";
const ADMIN_ID = "507f1f77bcf86cd799439034";
const TEACHER_ID = "507f1f77bcf86cd799439035";
const STUDENT_ID = "507f1f77bcf86cd799439036";
const BATCH_ID = "507f1f77bcf86cd799439041";

const baseEnv = {
  NODE_ENV: "test",
  PORT: "5000",
  LOG_LEVEL: "silent",
  MONGO_URI: "mongodb://127.0.0.1:27017/attendance_test",
  JWT_SECRET: "test_jwt_secret_at_least_32_characters_long",
  ADMIN_SECRET: "test_admin_secret_123",
  SETUP_TOKEN: "test_setup_token_12345",
  TEACHER_CODE: "",
  CLIENT_URL: "http://localhost:5173",
  RATE_LIMIT_MAX: "300",
  AUTH_RATE_LIMIT_MAX: "20",
};

const usersById: Record<string, Record<string, unknown>> = {
  [HOD_CSE_ID]: { _id: HOD_CSE_ID, role: "hod", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, status: "active", active: true },
  [HOD_ECE_ID]: { _id: HOD_ECE_ID, role: "hod", collegeId: COLLEGE_ID, departmentId: DEPT_ECE_ID, status: "active", active: true },
  [HOD_NODEPT_ID]: { _id: HOD_NODEPT_ID, role: "hod", collegeId: COLLEGE_ID, departmentId: null, status: "active", active: true },
  [ADMIN_ID]: { _id: ADMIN_ID, role: "college_admin", collegeId: COLLEGE_ID, status: "active", active: true },
  [TEACHER_ID]: { _id: TEACHER_ID, role: "teacher", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, status: "active", active: true },
  [STUDENT_ID]: { _id: STUDENT_ID, role: "student", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, status: "active", active: true },
};

function bearer(userId: string, role: string, departmentId?: string | null) {
  const token = jwt.sign(
    { sub: userId, role, collegeId: COLLEGE_ID, departmentId: departmentId ?? null, type: "access" },
    baseEnv.JWT_SECRET,
    { expiresIn: "15m" }
  );
  return `Bearer ${token}`;
}

function leanQuery<T>(value: T) {
  return {
    select: () => ({ lean: async () => value }),
    lean: async () => value,
  };
}

describe("HOD-only Teacher Excel Import", () => {
  const app = createApp(validateEnv(baseEnv));

  beforeAll(() => {
    Object.assign(process.env, baseEnv);
    resetEnvCache();
  });

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(User, "findById").mockImplementation((id: unknown) => leanQuery(usersById[String(id)] || null) as never);
    jest.spyOn(DepartmentModel, "findOne").mockImplementation(((query?: Record<string, unknown>) => {
      if (String(query?._id) === DEPT_CSE_ID) {
        return { lean: async () => ({ _id: DEPT_CSE_ID, name: "Computer Science", code: "CSE" }) };
      }
      if (String(query?._id) === DEPT_ECE_ID) {
        return { lean: async () => ({ _id: DEPT_ECE_ID, name: "Electronics", code: "ECE" }) };
      }
      return { lean: async () => null };
    }) as never);
    jest.spyOn(CollegeModel, "findById").mockReturnValue({
      lean: async () => ({ _id: COLLEGE_ID, name: "Test Engineering College" }),
    } as never);
    jest.spyOn(auditService, "recordAudit").mockResolvedValue(undefined as never);
    jest.spyOn(mail, "queueEmail").mockResolvedValue(undefined as never);
  });

  it("blocks college_admin, teacher, student, and dept-less HOD from the teacher template", async () => {
    for (const [id, role, dept] of [
      [ADMIN_ID, "college_admin", null],
      [TEACHER_ID, "teacher", DEPT_CSE_ID],
      [STUDENT_ID, "student", DEPT_CSE_ID],
      [HOD_NODEPT_ID, "hod", null],
    ] as const) {
      const res = await request(app)
        .get("/api/v1/imports/templates/teachers?format=xlsx")
        .set("Authorization", bearer(id, role, dept));
      expect(res.status).toBe(403);
    }
  });

  it("lets HOD download a passwordless XLSX template scoped to their department", async () => {
    const res = await request(app)
      .get("/api/v1/imports/templates/teachers?format=xlsx")
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on("data", (c: Buffer) => chunks.push(c));
        r.on("end", () => cb(null, Buffer.concat(chunks)));
      })
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID));

    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toContain("teachers-template.xlsx");
    const parsed = await readSpreadsheetBuffer(res.body as Buffer, "teachers-template.xlsx");
    expect(parsed).toHaveLength(1);
    expect(Object.keys(parsed[0]).sort()).toEqual(["department", "email", "name"]);
    expect(parsed[0].department).toBe("CSE");
  });

  it("blocks college_admin from previewing teacher Excel imports", async () => {
    const buf = await buildXlsxFromAoA([
      ["name", "email", "department"],
      ["Prof. One", "prof1@gmail.com", "CSE"],
    ]);
    const res = await request(app)
      .post("/api/v1/imports/preview")
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null))
      .field("type", "teachers")
      .attach("file", buf, "teachers.xlsx");
    expect(res.status).toBe(403);
  });

  it("validates department scoping, duplicates, and existing emails during HOD preview", async () => {
    jest.spyOn(ImportBatchModel, "findOne").mockReturnValue({ lean: async () => null } as never);
    jest.spyOn(User, "find").mockReturnValue(leanQuery([{ email: "existing@gmail.com" }]) as never);
    let savedBatch: Record<string, unknown> | null = null;
    jest.spyOn(ImportBatchModel, "create").mockImplementation(async (doc: Record<string, unknown>) => {
      savedBatch = doc;
      return { _id: BATCH_ID, ...doc } as never;
    });

    const buf = await buildXlsxFromAoA([
      ["name", "email", "department"],
      ["Prof. Valid", "valid1@gmail.com", "CSE"],
      ["Prof. DefaultDept", "valid2@gmail.com", ""],
      ["Prof. WrongDept", "wrongdept@gmail.com", "ECE"],
      ["Prof. Dup", "valid1@gmail.com", "CSE"],
      ["Prof. Existing", "existing@gmail.com", "CSE"],
    ]);

    const res = await request(app)
      .post("/api/v1/imports/preview")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .field("type", "teachers")
      .attach("file", buf, "teachers.xlsx");

    expect(res.status).toBe(201);
    expect(res.body.data.counts).toMatchObject({ total: 5, valid: 2, skipped: 3 });
    expect(res.body.data.previewRows).toHaveLength(5);
    expect(res.body.data.rowErrors.map((e: { field: string; message: string }) => e.message)).toEqual([
      "Only CSE teachers allowed for your department",
      "Duplicate email inside file",
      "Email already exists in DB",
    ]);
    expect(savedBatch).not.toBeNull();
    expect(String((savedBatch as unknown as { departmentId: unknown }).departmentId)).toBe(DEPT_CSE_ID);
  });

  it("commits valid teacher rows as invited accounts with activation codes and blocks wrong-dept/admin commit", async () => {
    const batchDoc = {
      _id: BATCH_ID,
      type: "teachers",
      departmentId: DEPT_CSE_ID,
      status: "preview",
      counts: { total: 1, valid: 1, created: 0, skipped: 0, failed: 0 },
      rowErrors: [] as Array<{ row: number; field: string; message: string }>,
      validRowsPreview: [
        { row: 2, name: "Prof. Asha", email: "asha@gmail.com", branch: "CSE", departmentId: DEPT_CSE_ID, password: "weak" },
      ],
      save: jest.fn().mockResolvedValue(undefined),
    };
    jest.spyOn(ImportBatchModel, "findById").mockResolvedValue(batchDoc as never);

    // College Admin cannot commit teacher batch
    const adminRes = await request(app)
      .post(`/api/v1/imports/${BATCH_ID}/commit`)
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null));
    expect(adminRes.status).toBe(403);

    // ECE HOD cannot commit CSE teacher batch
    const eceRes = await request(app)
      .post(`/api/v1/imports/${BATCH_ID}/commit`)
      .set("Authorization", bearer(HOD_ECE_ID, "hod", DEPT_ECE_ID));
    expect(eceRes.status).toBe(403);

    const createdUsers: Array<Record<string, unknown>> = [];
    jest.spyOn(User, "create").mockImplementation((async (doc: Record<string, unknown>) => {
      createdUsers.push(doc);
      return { _id: "507f1f77bcf86cd799439099", ...doc };
    }) as never);
    jest.spyOn(AuthTokenModel, "create").mockResolvedValue({} as never);

    // CSE HOD commits successfully
    const res = await request(app)
      .post(`/api/v1/imports/${BATCH_ID}/commit`)
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID));

    expect(res.status).toBe(200);
    expect(createdUsers).toHaveLength(1);
    expect(createdUsers[0]).toMatchObject({
      role: "teacher",
      status: "invited",
      active: false,
      password: null,
      departmentId: DEPT_CSE_ID,
      branch: "CSE",
    });
    expect(res.body.activationCodes).toHaveLength(1);
    expect(res.body.activationCodes[0].code).toMatch(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/);
    expect(auditService.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "import.commit", entityType: "ImportBatch" })
    );
  });
});
