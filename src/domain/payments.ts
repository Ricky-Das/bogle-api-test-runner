import { post, basicAuthHeader, ApiResponse } from "@/util/http";

/**
 * Payment domain logic for Finix integration
 */

export interface FinixConfig {
  apiBase: string;
  username: string;
  password: string;
}

export interface FinixIdentity {
  id: string;
  type: string;
  tags: Record<string, string>;
}

export interface FinixPaymentInstrument {
  id: string;
  type: string;
  fingerprint: string;
  tags: Record<string, string>;
}

export interface FinixTransfer {
  id: string;
  amount: number;
  currency: string;
  source: string;
  destination: string;
  processor: string;
  type: string;
}

/**
 * Make authenticated HTTP request to Finix API
 */
export async function httpRequestJSON<T = any>(
  config: FinixConfig,
  endpoint: string,
  data?: any
): Promise<ApiResponse<T>> {
  const url = `${config.apiBase}${endpoint}`;
  const headers = {
    Authorization: basicAuthHeader(config.username, config.password),
    "Finix-Version": "2018-01-01",
  };

  return post<T>(url, data, headers);
}

/**
 * Create a Finix identity for a customer
 */
export async function createFinixIdentity(
  config: FinixConfig,
  identityData: {
    entity: {
      first_name: string;
      last_name: string;
      email: string;
      phone: string;
      personal_address: {
        line1: string;
        city: string;
        region: string;
        postal_code: string;
        country: string;
      };
    };
  }
): Promise<FinixIdentity> {
  const response = await httpRequestJSON<FinixIdentity>(
    config,
    "/identities",
    identityData
  );

  return response.data;
}

/**
 * Create a payment instrument (card token) for an identity
 */
export async function createFinixPaymentInstrument(
  config: FinixConfig,
  identityId: string,
  cardData: {
    name: string;
    number: string;
    expiration_month: number;
    expiration_year: number;
    security_code: string;
    address: {
      line1: string;
      city: string;
      region: string;
      postal_code: string;
      country: string;
    };
  }
): Promise<FinixPaymentInstrument> {
  const payload = {
    ...cardData,
    type: "PAYMENT_CARD",
    identity: identityId,
  };

  const response = await httpRequestJSON<FinixPaymentInstrument>(
    config,
    "/payment_instruments",
    payload
  );

  return response.data;
}

/**
 * Create a card transfer using Finix
 */
export async function createFinixCardTransfer(
  config: FinixConfig,
  transferData: {
    amount: number;
    currency: string;
    source: string; // payment instrument ID
    merchant_identity: string;
    processor?: string;
    fee?: number;
    tags?: Record<string, string>;
  }
): Promise<FinixTransfer> {
  const response = await httpRequestJSON<FinixTransfer>(
    config,
    "/transfers",
    transferData
  );

  return response.data;
}
