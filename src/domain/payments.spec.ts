import nock from "nock";
import {
  httpRequestJSON,
  createFinixIdentity,
  createFinixPaymentInstrument,
  createFinixCardTransfer,
  FinixConfig,
} from "./payments";

describe("Payments domain", () => {
  const mockConfig: FinixConfig = {
    apiBase: "https://finix.sandbox-payments-api.com",
    username: "test_user",
    password: "test_pass",
  };

  beforeEach(() => {
    nock.cleanAll();
  });

  describe("httpRequestJSON", () => {
    it("should make authenticated request to Finix API", async () => {
      const responseData = { id: "test_123" };
      const expectedAuth = Buffer.from(
        `${mockConfig.username}:${mockConfig.password}`
      ).toString("base64");

      nock(mockConfig.apiBase)
        .matchHeader("authorization", `Basic ${expectedAuth}`)
        .matchHeader("finix-version", "2018-01-01")
        .post("/test-endpoint", { data: "test" })
        .reply(200, responseData);

      const response = await httpRequestJSON(mockConfig, "/test-endpoint", {
        data: "test",
      });

      expect(response.status).toBe(200);
      expect(response.data).toEqual(responseData);
    });

    it("should handle API errors", async () => {
      nock(mockConfig.apiBase)
        .post("/test-endpoint")
        .reply(400, { message: "Bad request" });

      await expect(
        httpRequestJSON(mockConfig, "/test-endpoint", {})
      ).rejects.toMatchObject({
        status: 400,
        details: { message: "Bad request" },
      });
    });
  });

  describe("createFinixIdentity", () => {
    it("should create a new identity successfully", async () => {
      const identityData = {
        entity: {
          first_name: "John",
          last_name: "Doe",
          email: "john@example.com",
          phone: "+1234567890",
          personal_address: {
            line1: "123 Main St",
            city: "San Francisco",
            region: "CA",
            postal_code: "94102",
            country: "USA",
          },
        },
      };

      const responseData = {
        id: "ID_123",
        type: "INDIVIDUAL_IDENTITY",
        tags: {},
      };

      nock(mockConfig.apiBase)
        .post("/identities", identityData)
        .reply(201, responseData);

      const result = await createFinixIdentity(mockConfig, identityData);

      expect(result).toEqual(responseData);
    });

    it("should handle identity creation errors", async () => {
      const identityData = {
        entity: {
          first_name: "John",
          last_name: "Doe",
          email: "invalid-email",
          phone: "+1234567890",
          personal_address: {
            line1: "123 Main St",
            city: "San Francisco",
            region: "CA",
            postal_code: "94102",
            country: "USA",
          },
        },
      };

      nock(mockConfig.apiBase)
        .post("/identities")
        .reply(422, { message: "Invalid email format" });

      await expect(
        createFinixIdentity(mockConfig, identityData)
      ).rejects.toMatchObject({
        status: 422,
      });
    });
  });

  describe("createFinixPaymentInstrument", () => {
    it("should create a payment instrument successfully", async () => {
      const identityId = "ID_123";
      const cardData = {
        name: "John Doe",
        number: "4111111111111111",
        expiration_month: 12,
        expiration_year: 2025,
        security_code: "123",
        address: {
          line1: "123 Main St",
          city: "San Francisco",
          region: "CA",
          postal_code: "94102",
          country: "USA",
        },
      };

      const expectedPayload = {
        ...cardData,
        type: "PAYMENT_CARD",
        identity: identityId,
      };

      const responseData = {
        id: "PI_123",
        type: "PAYMENT_CARD",
        fingerprint: "FP_123",
        tags: {},
      };

      nock(mockConfig.apiBase)
        .post("/payment_instruments", expectedPayload)
        .reply(201, responseData);

      const result = await createFinixPaymentInstrument(
        mockConfig,
        identityId,
        cardData
      );

      expect(result).toEqual(responseData);
    });

    it("should handle invalid card data", async () => {
      const identityId = "ID_123";
      const invalidCardData = {
        name: "John Doe",
        number: "1234", // invalid card number
        expiration_month: 12,
        expiration_year: 2025,
        security_code: "123",
        address: {
          line1: "123 Main St",
          city: "San Francisco",
          region: "CA",
          postal_code: "94102",
          country: "USA",
        },
      };

      nock(mockConfig.apiBase)
        .post("/payment_instruments")
        .reply(422, { message: "Invalid card number" });

      await expect(
        createFinixPaymentInstrument(mockConfig, identityId, invalidCardData)
      ).rejects.toMatchObject({
        status: 422,
      });
    });
  });

  describe("createFinixCardTransfer", () => {
    it("should create a transfer successfully", async () => {
      const transferData = {
        amount: 10000, // $100.00
        currency: "USD",
        source: "PI_123",
        merchant_identity: "ID_merchant",
        processor: "DUMMY_V1",
        fee: 100,
        tags: { order_id: "order_123" },
      };

      const responseData = {
        id: "TR_123",
        amount: 10000,
        currency: "USD",
        source: "PI_123",
        destination: "ID_merchant",
        processor: "DUMMY_V1",
        type: "DEBIT",
      };

      nock(mockConfig.apiBase)
        .post("/transfers", transferData)
        .reply(201, responseData);

      const result = await createFinixCardTransfer(mockConfig, transferData);

      expect(result).toEqual(responseData);
    });

    it("should handle transfer failures", async () => {
      const transferData = {
        amount: 10000,
        currency: "USD",
        source: "PI_invalid",
        merchant_identity: "ID_merchant",
      };

      nock(mockConfig.apiBase)
        .post("/transfers")
        .reply(402, { message: "Payment required - insufficient funds" });

      await expect(
        createFinixCardTransfer(mockConfig, transferData)
      ).rejects.toMatchObject({
        status: 402,
      });
    });

    it("should validate required transfer fields", async () => {
      const incompleteTransferData = {
        amount: 10000,
        currency: "USD",
        // missing source and merchant_identity
      };

      nock(mockConfig.apiBase)
        .post("/transfers")
        .reply(400, { message: "Missing required fields" });

      await expect(
        createFinixCardTransfer(mockConfig, incompleteTransferData as any)
      ).rejects.toMatchObject({
        status: 400,
      });
    });
  });
});
