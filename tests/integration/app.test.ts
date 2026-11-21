import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../../src/app";

describe("Express Application", () => {
  it("should return 404 for unknown route", async () => {
    const response = await request(app).get(
      "/__integration_test_unknown_route",
    );

    expect(response.status).toBe(404);
  });
});
