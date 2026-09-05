/**
 * Validation utilities for API requests and responses
 */

export interface ValidationSchema {
  [key: string]: {
    type: "string" | "number" | "boolean" | "object" | "array";
    required?: boolean;
    min?: number;
    max?: number;
    pattern?: RegExp;
  };
}

export interface ValidationResult {
  isValid: boolean;
  errors: string[];
}

/**
 * Validate an object against a schema
 */
export function validateSchema(
  data: any,
  schema: ValidationSchema
): ValidationResult {
  const errors: string[] = [];

  for (const [field, rules] of Object.entries(schema)) {
    const value = data[field];

    // Check required fields
    if (rules.required && (value === undefined || value === null)) {
      errors.push(`Field '${field}' is required`);
      continue;
    }

    if (value === undefined || value === null) {
      continue;
    }

    // Type validation
    const actualType = Array.isArray(value) ? "array" : typeof value;
    if (actualType !== rules.type) {
      errors.push(
        `Field '${field}' must be of type ${rules.type}, got ${actualType}`
      );
      continue;
    }

    // String validations
    if (rules.type === "string" && typeof value === "string") {
      if (rules.min && value.length < rules.min) {
        errors.push(
          `Field '${field}' must be at least ${rules.min} characters`
        );
      }
      if (rules.max && value.length > rules.max) {
        errors.push(`Field '${field}' must be at most ${rules.max} characters`);
      }
      if (rules.pattern && !rules.pattern.test(value)) {
        errors.push(`Field '${field}' does not match required pattern`);
      }
    }

    // Number validations
    if (rules.type === "number" && typeof value === "number") {
      if (rules.min !== undefined && value < rules.min) {
        errors.push(`Field '${field}' must be at least ${rules.min}`);
      }
      if (rules.max !== undefined && value > rules.max) {
        errors.push(`Field '${field}' must be at most ${rules.max}`);
      }
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

/**
 * Common schemas for API validation
 */
export const schemas = {
  checkoutSession: {
    amount: { type: "number" as const, required: true, min: 1 },
    currency: {
      type: "string" as const,
      required: true,
      pattern: /^[A-Z]{3}$/,
    },
    description: { type: "string" as const, max: 500 },
  },

  payment: {
    session_id: { type: "string" as const, required: true },
    payment_method: { type: "object" as const, required: true },
    amount: { type: "number" as const, required: true, min: 1 },
  },

  webhook: {
    type: { type: "string" as const, required: true },
    data: { type: "object" as const, required: true },
    created_at: { type: "string" as const, required: true },
  },
};
