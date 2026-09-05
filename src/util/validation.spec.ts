import { validateSchema, schemas, ValidationSchema } from "./validation";

describe("Validation utilities", () => {
  describe("validateSchema", () => {
    const testSchema: ValidationSchema = {
      name: { type: "string", required: true, min: 2, max: 50 },
      age: { type: "number", required: true, min: 0, max: 150 },
      email: {
        type: "string",
        required: false,
        pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
      },
      active: { type: "boolean", required: false },
      tags: { type: "array", required: false },
      metadata: { type: "object", required: false },
    };

    it("should validate a valid object", () => {
      const validData = {
        name: "John Doe",
        age: 30,
        email: "john@example.com",
        active: true,
        tags: ["user", "premium"],
        metadata: { tier: "gold" },
      };

      const result = validateSchema(validData, testSchema);

      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it("should reject missing required fields", () => {
      const invalidData = {
        age: 30,
      };

      const result = validateSchema(invalidData, testSchema);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain("Field 'name' is required");
    });

    it("should reject wrong types", () => {
      const invalidData = {
        name: "John Doe",
        age: "thirty", // should be number
      };

      const result = validateSchema(invalidData, testSchema);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain(
        "Field 'age' must be of type number, got string"
      );
    });

    it("should validate string length constraints", () => {
      const shortName = {
        name: "X", // too short
        age: 30,
      };

      const longName = {
        name: "X".repeat(51), // too long
        age: 30,
      };

      expect(validateSchema(shortName, testSchema).errors).toContain(
        "Field 'name' must be at least 2 characters"
      );

      expect(validateSchema(longName, testSchema).errors).toContain(
        "Field 'name' must be at most 50 characters"
      );
    });

    it("should validate number range constraints", () => {
      const negativeAge = {
        name: "John",
        age: -1, // too low
      };

      const highAge = {
        name: "John",
        age: 200, // too high
      };

      expect(validateSchema(negativeAge, testSchema).errors).toContain(
        "Field 'age' must be at least 0"
      );

      expect(validateSchema(highAge, testSchema).errors).toContain(
        "Field 'age' must be at most 150"
      );
    });

    it("should validate regex patterns", () => {
      const invalidEmail = {
        name: "John",
        age: 30,
        email: "not-an-email",
      };

      const result = validateSchema(invalidEmail, testSchema);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain(
        "Field 'email' does not match required pattern"
      );
    });

    it("should handle optional fields gracefully", () => {
      const minimalData = {
        name: "John",
        age: 30,
      };

      const result = validateSchema(minimalData, testSchema);

      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });
  });

  describe("predefined schemas", () => {
    describe("checkoutSession schema", () => {
      it("should validate a valid checkout session", () => {
        const validSession = {
          amount: 2500,
          currency: "USD",
          description: "Test payment",
        };

        const result = validateSchema(validSession, schemas.checkoutSession);

        expect(result.isValid).toBe(true);
      });

      it("should reject invalid currency format", () => {
        const invalidSession = {
          amount: 2500,
          currency: "usd", // should be uppercase
        };

        const result = validateSchema(invalidSession, schemas.checkoutSession);

        expect(result.isValid).toBe(false);
        expect(result.errors).toContain(
          "Field 'currency' does not match required pattern"
        );
      });

      it("should reject zero or negative amounts", () => {
        const invalidSession = {
          amount: 0,
          currency: "USD",
        };

        const result = validateSchema(invalidSession, schemas.checkoutSession);

        expect(result.isValid).toBe(false);
        expect(result.errors).toContain("Field 'amount' must be at least 1");
      });
    });

    describe("payment schema", () => {
      it("should validate a valid payment request", () => {
        const validPayment = {
          session_id: "cs_test_123",
          payment_method: {
            type: "card",
            card_token: "tok_123",
          },
          amount: 2500,
        };

        const result = validateSchema(validPayment, schemas.payment);

        expect(result.isValid).toBe(true);
      });

      it("should require all mandatory fields", () => {
        const incompletePayment = {
          session_id: "cs_test_123",
          // missing payment_method and amount
        };

        const result = validateSchema(incompletePayment, schemas.payment);

        expect(result.isValid).toBe(false);
        expect(result.errors).toContain("Field 'payment_method' is required");
        expect(result.errors).toContain("Field 'amount' is required");
      });
    });

    describe("webhook schema", () => {
      it("should validate a valid webhook event", () => {
        const validWebhook = {
          type: "transfer.succeeded",
          data: {
            object: { id: "tr_123", amount: 2500 },
          },
          created_at: "2023-09-24T12:00:00Z",
        };

        const result = validateSchema(validWebhook, schemas.webhook);

        expect(result.isValid).toBe(true);
      });

      it("should require all webhook fields", () => {
        const incompleteWebhook = {
          type: "transfer.succeeded",
          // missing data and created_at
        };

        const result = validateSchema(incompleteWebhook, schemas.webhook);

        expect(result.isValid).toBe(false);
        expect(result.errors).toContain("Field 'data' is required");
        expect(result.errors).toContain("Field 'created_at' is required");
      });
    });
  });
});
