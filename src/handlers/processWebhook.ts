import { validateSchema, schemas } from "@/util/validation";
import { hmacVerify } from "@/util/crypto";

/**
 * Handler for processing webhook events
 */

export interface WebhookEvent {
  type: string;
  data: {
    object: any;
    previous_attributes?: any;
  };
  created_at: string;
  livemode: boolean;
}

export interface WebhookProcessingResult {
  processed: boolean;
  eventType: string;
  sqlQuery?: string;
  parameters?: any[];
  error?: string;
}

/**
 * Process webhook event and generate SQL operations
 */
export async function processWebhook(
  payload: string,
  signature?: string,
  hmacSecret?: string
): Promise<WebhookProcessingResult> {
  try {
    // Verify HMAC signature if provided
    if (signature && hmacSecret) {
      const isValid = hmacVerify(payload, hmacSecret, signature);
      if (!isValid) {
        throw new Error("Invalid webhook signature");
      }
    }

    // Parse webhook payload
    let event: WebhookEvent;
    try {
      event = JSON.parse(payload);
    } catch (error) {
      throw new Error("Invalid JSON payload");
    }

    // Validate webhook schema
    const validation = validateSchema(event, schemas.webhook);
    if (!validation.isValid) {
      throw new Error(
        `Webhook validation failed: ${validation.errors.join(", ")}`
      );
    }

    // Map event types to SQL operations
    const result = mapEventToSQL(event);

    return {
      processed: true,
      eventType: event.type,
      ...result,
    };
  } catch (error) {
    return {
      processed: false,
      eventType: "unknown",
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

/**
 * Map webhook event types to SQL WHERE conditions and operations
 */
function mapEventToSQL(event: WebhookEvent): Partial<WebhookProcessingResult> {
  const { type, data } = event;

  switch (type) {
    case "transfer.succeeded":
      return {
        sqlQuery: "UPDATE payments SET status = ? WHERE transfer_id = ?",
        parameters: ["succeeded", data.object.id],
      };

    case "transfer.failed":
      return {
        sqlQuery:
          "UPDATE payments SET status = ?, failure_reason = ? WHERE transfer_id = ?",
        parameters: [
          "failed",
          data.object.failure_message || "Unknown error",
          data.object.id,
        ],
      };

    case "payment_instrument.created":
      return {
        sqlQuery:
          "INSERT INTO payment_instruments (id, fingerprint, type, created_at) VALUES (?, ?, ?, ?)",
        parameters: [
          data.object.id,
          data.object.fingerprint,
          data.object.type,
          event.created_at,
        ],
      };

    case "identity.created":
      return {
        sqlQuery:
          "INSERT INTO identities (id, type, tags, created_at) VALUES (?, ?, ?, ?)",
        parameters: [
          data.object.id,
          data.object.type,
          JSON.stringify(data.object.tags || {}),
          event.created_at,
        ],
      };

    default:
      return {
        sqlQuery:
          "INSERT INTO webhook_events (type, data, processed_at) VALUES (?, ?, ?)",
        parameters: [type, JSON.stringify(data), new Date().toISOString()],
      };
  }
}
