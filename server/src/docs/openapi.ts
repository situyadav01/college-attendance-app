export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "College Attendance Management API",
    version: "1.0.0",
    description:
      "Single-college attendance management API (retaining internal collegeId data scoping) with first-run setup, RBAC (college_admin, hod, teacher, student), Zod validation, security middleware, and structured errors.",
  },
  servers: [{ url: "/api/v1", description: "API v1" }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
      },
    },
    schemas: {
      ErrorResponse: {
        type: "object",
        properties: {
          code: { type: "string", example: "VALIDATION_ERROR" },
          message: { type: "string", example: "Invalid request body" },
          details: {
            type: "array",
            items: {
              type: "object",
              properties: {
                field: { type: "string" },
                message: { type: "string" },
              },
            },
          },
          requestId: { type: "string" },
        },
        required: ["code", "message"],
      },
      LoginRequest: {
        type: "object",
        required: ["email", "password"],
        properties: {
          email: { type: "string", format: "email" },
          password: { type: "string" },
        },
      },
    },
  },
  paths: {
    "/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Login with email and password",
        requestBody: {
          required: true,
          content: {
            "application/json": { schema: { $ref: "#/components/schemas/LoginRequest" } },
          },
        },
        responses: {
          "200": { description: "JWT token and user profile" },
          "400": { description: "Validation error" },
          "401": { description: "Invalid credentials" },
        },
      },
    },
    "/auth/signup": {
      post: {
        tags: ["Auth"],
        summary: "Register user account (admin requires ADMIN_SECRET; replaced by invite/approval in Phase 2)",
        responses: {
          "201": { description: "User created" },
          "400": { description: "Validation error" },
          "403": { description: "Invalid admin key or teacher code" },
          "409": { description: "Email already registered" },
        },
      },
    },
    "/auth/me": {
      get: {
        tags: ["Auth"],
        security: [{ bearerAuth: [] }],
        summary: "Get current authenticated user",
        responses: {
          "200": { description: "Current user" },
          "401": { description: "Unauthorized" },
        },
      },
    },
    "/auth/change-password": {
      put: {
        tags: ["Auth"],
        security: [{ bearerAuth: [] }],
        summary: "Change authenticated user password",
        responses: {
          "200": { description: "Password changed" },
          "400": { description: "Validation or wrong current password" },
        },
      },
    },
    "/admin/stats": {
      get: {
        tags: ["Admin"],
        security: [{ bearerAuth: [] }],
        summary: "Dashboard counts for active students, teachers, subjects, and classes",
        responses: { "200": { description: "Stats payload" } },
      },
    },
    "/admin/report": {
      get: {
        tags: ["Admin"],
        security: [{ bearerAuth: [] }],
        summary: "Class-wise attendance report (sorted subjects, active students only)",
        responses: { "200": { description: "Class report" } },
      },
    },
    "/teacher/today": {
      get: {
        tags: ["Teacher"],
        security: [{ bearerAuth: [] }],
        summary: "Today's scheduled classes for authenticated teacher",
        responses: { "200": { description: "Today's classes" } },
      },
    },
    "/teacher/attendance": {
      get: {
        tags: ["Teacher"],
        security: [{ bearerAuth: [] }],
        summary: "Get existing attendance for a subject/date/period",
        responses: { "200": { description: "Attendance records" } },
      },
      post: {
        tags: ["Teacher"],
        security: [{ bearerAuth: [] }],
        summary: "Mark or update attendance for a subject/date/period",
        responses: { "200": { description: "Attendance saved" } },
      },
    },
    "/student/attendance": {
      get: {
        tags: ["Student"],
        security: [{ bearerAuth: [] }],
        summary: "Subject-wise and overall attendance summary for authenticated student",
        responses: { "200": { description: "Student attendance summary" } },
      },
    },
    "/student/timetable": {
      get: {
        tags: ["Student"],
        security: [{ bearerAuth: [] }],
        summary: "Student's class timetable",
        responses: { "200": { description: "Timetable slots" } },
      },
    },
  },
};
