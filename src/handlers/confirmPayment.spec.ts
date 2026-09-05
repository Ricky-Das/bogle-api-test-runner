import { confirmPayment, PaymentRequest } from "./confirmPayment";

describe("confirmPayment handler", () => {
  const validPaymentRequest: PaymentRequest = {
    session_id: "cs_test_123456",
    payment_method: {
      type: "card",
      card_token: "PI_test_card_token",
      billing_postal_code: "94102",
    },
    amount: 2500,
    currency: "USD",
    idempotency_key: "idem_test_123",
  };

  describe("successful payment processing", () => {
    it("should process a valid payment request", async () => {
      const result = await confirmPayment(validPaymentRequest);

      expect(result).toMatchObject({
        id: expect.stringMatching(/^pay_\d+_[a-z0-9]{9}$/),
        status: "processing",
        amount: 2500,
        currency: "USD",
        session_id: "cs_test_123456",
        created_at: expect.stringMatching(
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/
        ),
      });
    });

    it("should use default currency when not provided", async () => {
      const requestWithoutCurrency = { ...validPaymentRequest };
      delete requestWithoutCurrency.currency;

      const result = await confirmPayment(requestWithoutCurrency);

      expect(result.currency).toBe("USD");
    });

    it("should process payment without idempotency key", async () => {
      const requestWithoutIdempotency = { ...validPaymentRequest };
      delete requestWithoutIdempotency.idempotency_key;

      const result = await confirmPayment(requestWithoutIdempotency);

      expect(result.status).toBe("processing");
    });
  });

  describe("validation errors", () => {
    it("should reject request missing required fields", async () => {
      const invalidRequest = {
        session_id: "cs_test_123456",
        // missing payment_method and amount
      } as PaymentRequest;

      await expect(confirmPayment(invalidRequest)).rejects.toThrow(
        "Validation failed"
      );
    });

    it("should reject request with wrong amount type", async () => {
      const invalidRequest = {
        ...validPaymentRequest,
        amount: "twenty-five dollars", // should be number
      } as any;

      await expect(confirmPayment(invalidRequest)).rejects.toThrow(
        "Validation failed"
      );
    });

    it("should reject unsupported payment method type", async () => {
      const invalidRequest = {
        ...validPaymentRequest,
        payment_method: {
          type: "bank_account", // unsupported
          account_number: "123456789",
          routing_number: "021000021",
        },
      } as any;

      await expect(confirmPayment(invalidRequest)).rejects.toThrow(
        "Only card payments are supported"
      );
    });

    it("should reject invalid card token format", async () => {
      const invalidRequest = {
        ...validPaymentRequest,
        payment_method: {
          ...validPaymentRequest.payment_method,
          card_token: "invalid_token_format",
        },
      };

      await expect(confirmPayment(invalidRequest)).rejects.toThrow(
        "Invalid card token format"
      );
    });

    it("should reject missing postal code", async () => {
      const invalidRequest = {
        ...validPaymentRequest,
        payment_method: {
          ...validPaymentRequest.payment_method,
          billing_postal_code: "",
        },
      };

      await expect(confirmPayment(invalidRequest)).rejects.toThrow(
        "Valid billing postal code is required"
      );
    });

    it("should reject short postal code", async () => {
      const invalidRequest = {
        ...validPaymentRequest,
        payment_method: {
          ...validPaymentRequest.payment_method,
          billing_postal_code: "123", // too short
        },
      };

      await expect(confirmPayment(invalidRequest)).rejects.toThrow(
        "Valid billing postal code is required"
      );
    });
  });

  describe("idempotency handling", () => {
    it("should reject duplicate idempotency key", async () => {
      const existingPayments = new Set(["idem_test_123"]);

      await expect(
        confirmPayment(validPaymentRequest, existingPayments)
      ).rejects.toThrow("Payment with this idempotency key already exists");
    });

    it("should allow different idempotency keys", async () => {
      const existingPayments = new Set(["idem_other_key"]);

      const result = await confirmPayment(
        validPaymentRequest,
        existingPayments
      );

      expect(result.status).toBe("processing");
    });

    it("should allow same request without idempotency key even if others exist", async () => {
      const requestWithoutIdempotency = { ...validPaymentRequest };
      delete requestWithoutIdempotency.idempotency_key;

      const existingPayments = new Set(["idem_other_key"]);

      const result = await confirmPayment(
        requestWithoutIdempotency,
        existingPayments
      );

      expect(result.status).toBe("processing");
    });
  });

  describe("response format", () => {
    it("should generate unique payment IDs", async () => {
      const result1 = await confirmPayment(validPaymentRequest);
      const result2 = await confirmPayment({
        ...validPaymentRequest,
        idempotency_key: "different_key",
      });

      expect(result1.id).not.toBe(result2.id);
    });

    it("should include all required response fields", async () => {
      const result = await confirmPayment(validPaymentRequest);

      expect(result).toHaveProperty("id");
      expect(result).toHaveProperty("status");
      expect(result).toHaveProperty("amount");
      expect(result).toHaveProperty("currency");
      expect(result).toHaveProperty("session_id");
      expect(result).toHaveProperty("created_at");
    });

    it("should always return processing status", async () => {
      const result = await confirmPayment(validPaymentRequest);

      expect(result.status).toBe("processing");
    });

    it("should preserve original amount and session_id", async () => {
      const result = await confirmPayment(validPaymentRequest);

      expect(result.amount).toBe(validPaymentRequest.amount);
      expect(result.session_id).toBe(validPaymentRequest.session_id);
    });
  });
});
