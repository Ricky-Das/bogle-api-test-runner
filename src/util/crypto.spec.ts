import { hmacVerify, hmacSign } from "./crypto";

describe("Crypto utilities", () => {
  const testSecret = "test-secret-key";
  const testPayload = "test-payload-data";

  describe("hmacSign", () => {
    it("should generate a valid HMAC signature", () => {
      const signature = hmacSign(testPayload, testSecret);

      expect(signature).toBeDefined();
      expect(typeof signature).toBe("string");
      expect(signature.length).toBe(64); // SHA256 hex length
    });

    it("should generate consistent signatures for same input", () => {
      const signature1 = hmacSign(testPayload, testSecret);
      const signature2 = hmacSign(testPayload, testSecret);

      expect(signature1).toBe(signature2);
    });

    it("should generate different signatures for different payloads", () => {
      const signature1 = hmacSign("payload1", testSecret);
      const signature2 = hmacSign("payload2", testSecret);

      expect(signature1).not.toBe(signature2);
    });

    it("should generate different signatures for different secrets", () => {
      const signature1 = hmacSign(testPayload, "secret1");
      const signature2 = hmacSign(testPayload, "secret2");

      expect(signature1).not.toBe(signature2);
    });
  });

  describe("hmacVerify", () => {
    it("should verify a valid signature", () => {
      const signature = hmacSign(testPayload, testSecret);
      const isValid = hmacVerify(testPayload, testSecret, signature);

      expect(isValid).toBe(true);
    });

    it("should verify a valid signature with sha256= prefix", () => {
      const signature = hmacSign(testPayload, testSecret);
      const prefixedSignature = `sha256=${signature}`;
      const isValid = hmacVerify(testPayload, testSecret, prefixedSignature);

      expect(isValid).toBe(true);
    });

    it("should reject an invalid signature", () => {
      const invalidSignature = "invalid-signature";
      const isValid = hmacVerify(testPayload, testSecret, invalidSignature);

      expect(isValid).toBe(false);
    });

    it("should reject signature with wrong secret", () => {
      const signature = hmacSign(testPayload, testSecret);
      const isValid = hmacVerify(testPayload, "wrong-secret", signature);

      expect(isValid).toBe(false);
    });

    it("should reject signature with wrong payload", () => {
      const signature = hmacSign(testPayload, testSecret);
      const isValid = hmacVerify("wrong-payload", testSecret, signature);

      expect(isValid).toBe(false);
    });

    it("should handle malformed signatures gracefully", () => {
      const isValid = hmacVerify(testPayload, testSecret, "malformed");

      expect(isValid).toBe(false);
    });

    it("should handle empty inputs gracefully", () => {
      expect(hmacVerify("", testSecret, "")).toBe(false);
      expect(hmacVerify(testPayload, "", "signature")).toBe(false);
    });
  });
});
