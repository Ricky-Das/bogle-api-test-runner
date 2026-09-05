import nock from "nock";
import {
  jsonRequest,
  get,
  post,
  basicAuthHeader,
  bearerAuthHeader,
} from "./http";

describe("HTTP utilities", () => {
  const baseUrl = "https://api.example.com";

  beforeEach(() => {
    nock.cleanAll();
  });

  describe("jsonRequest", () => {
    it("should make a successful GET request", async () => {
      const responseData = { message: "success" };

      nock(baseUrl).get("/test").reply(200, responseData);

      const response = await jsonRequest(`${baseUrl}/test`, { method: "GET" });

      expect(response.status).toBe(200);
      expect(response.data).toEqual(responseData);
      expect(response.statusText).toBeDefined();
    });

    it("should make a successful POST request with data", async () => {
      const requestData = { name: "test" };
      const responseData = { id: 1, name: "test" };

      nock(baseUrl).post("/test", requestData).reply(201, responseData);

      const response = await jsonRequest(`${baseUrl}/test`, {
        method: "POST",
        data: requestData,
      });

      expect(response.status).toBe(201);
      expect(response.data).toEqual(responseData);
    });

    it("should include proper headers", async () => {
      nock(baseUrl)
        .matchHeader("content-type", "application/json")
        .matchHeader("accept", "application/json")
        .matchHeader("authorization", "Bearer token123")
        .get("/test")
        .reply(200, {});

      await jsonRequest(`${baseUrl}/test`, {
        method: "GET",
        headers: {
          Authorization: "Bearer token123",
        },
      });
    });

    it("should handle HTTP errors properly", async () => {
      const errorResponse = { error: "Not found" };

      nock(baseUrl).get("/test").reply(404, errorResponse);

      await expect(
        jsonRequest(`${baseUrl}/test`, { method: "GET" })
      ).rejects.toMatchObject({
        status: 404,
        details: errorResponse,
      });
    });

    it("should handle network errors", async () => {
      nock(baseUrl).get("/test").replyWithError("Network error");

      await expect(
        jsonRequest(`${baseUrl}/test`, { method: "GET" })
      ).rejects.toMatchObject({
        message: expect.stringContaining("Network error"),
      });
    });

    it("should respect timeout settings", async () => {
      nock(baseUrl)
        .get("/test")
        .delay(2000) // 2 second delay
        .reply(200, {});

      await expect(
        jsonRequest(`${baseUrl}/test`, {
          method: "GET",
          timeout: 1000, // 1 second timeout
        })
      ).rejects.toMatchObject({
        code: "ECONNABORTED",
      });
    });
  });

  describe("get helper", () => {
    it("should make a GET request", async () => {
      const responseData = { data: "test" };

      nock(baseUrl).get("/endpoint").reply(200, responseData);

      const response = await get(`${baseUrl}/endpoint`);

      expect(response.status).toBe(200);
      expect(response.data).toEqual(responseData);
    });

    it("should include custom headers", async () => {
      nock(baseUrl)
        .matchHeader("x-api-key", "test-key")
        .get("/endpoint")
        .reply(200, {});

      await get(`${baseUrl}/endpoint`, { "X-API-Key": "test-key" });
    });
  });

  describe("post helper", () => {
    it("should make a POST request with data", async () => {
      const requestData = { name: "test" };
      const responseData = { id: 1 };

      nock(baseUrl).post("/endpoint", requestData).reply(201, responseData);

      const response = await post(`${baseUrl}/endpoint`, requestData);

      expect(response.status).toBe(201);
      expect(response.data).toEqual(responseData);
    });

    it("should make a POST request without data", async () => {
      nock(baseUrl).post("/endpoint").reply(200, {});

      const response = await post(`${baseUrl}/endpoint`);

      expect(response.status).toBe(200);
    });

    it("should include custom headers", async () => {
      nock(baseUrl)
        .matchHeader("authorization", "Bearer token")
        .post("/endpoint")
        .reply(200, {});

      await post(`${baseUrl}/endpoint`, {}, { Authorization: "Bearer token" });
    });
  });

  describe("auth helpers", () => {
    describe("basicAuthHeader", () => {
      it("should generate correct Basic auth header", () => {
        const header = basicAuthHeader("username", "password");
        const expectedEncoded =
          Buffer.from("username:password").toString("base64");

        expect(header).toBe(`Basic ${expectedEncoded}`);
      });

      it("should handle special characters", () => {
        const header = basicAuthHeader("user@domain.com", "p@ssw0rd!");
        const decoded = Buffer.from(
          header.replace("Basic ", ""),
          "base64"
        ).toString();

        expect(decoded).toBe("user@domain.com:p@ssw0rd!");
      });
    });

    describe("bearerAuthHeader", () => {
      it("should generate correct Bearer auth header", () => {
        const token = "abc123xyz";
        const header = bearerAuthHeader(token);

        expect(header).toBe(`Bearer ${token}`);
      });
    });
  });
});
