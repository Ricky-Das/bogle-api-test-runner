import { processWebhook } from "./processWebhook";
import { hmacSign } from "@/util/crypto";

describe("processWebhook handler", () => {
  const validWebhookPayload = {
    type: "transfer.succeeded",
    data: {
      object: {
        id: "TR_test_123",
        amount: 10000,
        status: "succeeded",
      },
    },
    created_at: "2023-09-24T12:00:00Z",
    livemode: false,
  };

  const validPayloadString = JSON.stringify(validWebhookPayload);
  const testSecret = "test-webhook-secret";

  describe("successful webhook processing", () => {
    it("should process a valid webhook without signature verification", async () => {
      const result = await processWebhook(validPayloadString);

      expect(result).toMatchObject({
        processed: true,
        eventType: "transfer.succeeded",
        sqlQuery: "UPDATE payments SET status = ? WHERE transfer_id = ?",
        parameters: ["succeeded", "TR_test_123"],
      });
    });

    it("should process a valid webhook with valid HMAC signature", async () => {
      const signature = hmacSign(validPayloadString, testSecret);

      const result = await processWebhook(
        validPayloadString,
        signature,
        testSecret
      );

      expect(result).toMatchObject({
        processed: true,
        eventType: "transfer.succeeded",
      });
    });

    it("should process webhook with sha256= prefixed signature", async () => {
      const signature = `sha256=${hmacSign(validPayloadString, testSecret)}`;

      const result = await processWebhook(
        validPayloadString,
        signature,
        testSecret
      );

      expect(result.processed).toBe(true);
    });
  });

  describe("signature verification", () => {
    it("should reject webhook with invalid signature", async () => {
      const invalidSignature = "invalid-signature";

      const result = await processWebhook(
        validPayloadString,
        invalidSignature,
        testSecret
      );

      expect(result).toMatchObject({
        processed: false,
        eventType: "unknown",
        error: "Invalid webhook signature",
      });
    });

    it("should reject webhook with wrong secret", async () => {
      const signature = hmacSign(validPayloadString, "wrong-secret");

      const result = await processWebhook(
        validPayloadString,
        signature,
        testSecret
      );

      expect(result).toMatchObject({
        processed: false,
        error: "Invalid webhook signature",
      });
    });

    it("should process webhook when no signature verification required", async () => {
      const result = await processWebhook(validPayloadString);

      expect(result.processed).toBe(true);
    });
  });

  describe("payload validation", () => {
    it("should reject invalid JSON payload", async () => {
      const invalidJson = "{ invalid json }";

      const result = await processWebhook(invalidJson);

      expect(result).toMatchObject({
        processed: false,
        eventType: "unknown",
        error: "Invalid JSON payload",
      });
    });

    it("should reject payload missing required fields", async () => {
      const incompletePayload = JSON.stringify({
        type: "transfer.succeeded",
        // missing data and created_at
      });

      const result = await processWebhook(incompletePayload);

      expect(result).toMatchObject({
        processed: false,
        eventType: "unknown",
        error: expect.stringContaining("Webhook validation failed"),
      });
    });
  });

  describe("event type mapping", () => {
    it("should map transfer.succeeded events", async () => {
      const payload = JSON.stringify({
        ...validWebhookPayload,
        type: "transfer.succeeded",
      });

      const result = await processWebhook(payload);

      expect(result).toMatchObject({
        eventType: "transfer.succeeded",
        sqlQuery: "UPDATE payments SET status = ? WHERE transfer_id = ?",
        parameters: ["succeeded", "TR_test_123"],
      });
    });

    it("should map transfer.failed events", async () => {
      const payload = JSON.stringify({
        ...validWebhookPayload,
        type: "transfer.failed",
        data: {
          object: {
            id: "TR_test_456",
            status: "failed",
            failure_message: "Insufficient funds",
          },
        },
      });

      const result = await processWebhook(payload);

      expect(result).toMatchObject({
        eventType: "transfer.failed",
        sqlQuery:
          "UPDATE payments SET status = ?, failure_reason = ? WHERE transfer_id = ?",
        parameters: ["failed", "Insufficient funds", "TR_test_456"],
      });
    });

    it("should map payment_instrument.created events", async () => {
      const payload = JSON.stringify({
        ...validWebhookPayload,
        type: "payment_instrument.created",
        data: {
          object: {
            id: "PI_test_789",
            fingerprint: "FP_abc123",
            type: "PAYMENT_CARD",
          },
        },
      });

      const result = await processWebhook(payload);

      expect(result).toMatchObject({
        eventType: "payment_instrument.created",
        sqlQuery:
          "INSERT INTO payment_instruments (id, fingerprint, type, created_at) VALUES (?, ?, ?, ?)",
        parameters: [
          "PI_test_789",
          "FP_abc123",
          "PAYMENT_CARD",
          "2023-09-24T12:00:00Z",
        ],
      });
    });

    it("should map identity.created events", async () => {
      const payload = JSON.stringify({
        ...validWebhookPayload,
        type: "identity.created",
        data: {
          object: {
            id: "ID_test_999",
            type: "INDIVIDUAL_IDENTITY",
            tags: { customer_id: "cust_123" },
          },
        },
      });

      const result = await processWebhook(payload);

      expect(result).toMatchObject({
        eventType: "identity.created",
        sqlQuery:
          "INSERT INTO identities (id, type, tags, created_at) VALUES (?, ?, ?, ?)",
        parameters: [
          "ID_test_999",
          "INDIVIDUAL_IDENTITY",
          '{"customer_id":"cust_123"}',
          "2023-09-24T12:00:00Z",
        ],
      });
    });

    it("should handle unknown event types", async () => {
      const payload = JSON.stringify({
        ...validWebhookPayload,
        type: "unknown.event.type",
        data: {
          object: { id: "unknown_123" },
        },
      });

      const result = await processWebhook(payload);

      expect(result).toMatchObject({
        eventType: "unknown.event.type",
        sqlQuery:
          "INSERT INTO webhook_events (type, data, processed_at) VALUES (?, ?, ?)",
        parameters: [
          "unknown.event.type",
          JSON.stringify({ object: { id: "unknown_123" } }),
          expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/),
        ],
      });
    });
  });

  describe("error handling", () => {
    it("should handle missing failure_message in transfer.failed", async () => {
      const payload = JSON.stringify({
        ...validWebhookPayload,
        type: "transfer.failed",
        data: {
          object: {
            id: "TR_test_failed",
            status: "failed",
            // no failure_message
          },
        },
      });

      const result = await processWebhook(payload);

      expect(result.parameters).toEqual([
        "failed",
        "Unknown error",
        "TR_test_failed",
      ]);
    });

    it("should handle missing tags in identity.created", async () => {
      const payload = JSON.stringify({
        ...validWebhookPayload,
        type: "identity.created",
        data: {
          object: {
            id: "ID_test_no_tags",
            type: "INDIVIDUAL_IDENTITY",
            // no tags property
          },
        },
      });

      const result = await processWebhook(payload);

      expect(result.parameters?.[2]).toBe("{}"); // empty tags JSON
    });
  });
});
