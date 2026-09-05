import { validateSchema, schemas } from "@/util/validation";

/**
 * Handler for confirming payment requests
 */

export interface PaymentRequest {
  session_id: string;
  payment_method: {
    type: "card";
    card_token: string;
    billing_postal_code: string;
  };
  amount: number;
  currency?: string;
  idempotency_key?: string;
}

export interface PaymentResponse {
  id: string;
  status: "processing" | "succeeded" | "failed";
  amount: number;
  currency: string;
  session_id: string;
  created_at: string;
}

/**
 * Validate and process a payment confirmation request
 */
export async function confirmPayment(
  request: PaymentRequest,
  existingPayments: Set<string> = new Set()
): Promise<PaymentResponse> {
  // Validate request schema
  const validation = validateSchema(request, schemas.payment);
  if (!validation.isValid) {
    throw new Error(`Validation failed: ${validation.errors.join(", ")}`);
  }

  // Check idempotency
  if (
    request.idempotency_key &&
    existingPayments.has(request.idempotency_key)
  ) {
    throw new Error("Payment with this idempotency key already exists");
  }

  // Validate payment method
  if (request.payment_method.type !== "card") {
    throw new Error("Only card payments are supported");
  }

  if (!request.payment_method.card_token?.startsWith("PI")) {
    throw new Error("Invalid card token format");
  }

  // Validate postal code
  const postalCode = request.payment_method.billing_postal_code;
  if (!postalCode || postalCode.length < 5) {
    throw new Error("Valid billing postal code is required");
  }

  // Simulate payment processing
  const paymentId = `pay_${Date.now()}_${Math.random()
    .toString(36)
    .substr(2, 9)}`;

  return {
    id: paymentId,
    status: "processing",
    amount: request.amount,
    currency: request.currency || "USD",
    session_id: request.session_id,
    created_at: new Date().toISOString(),
  };
}
