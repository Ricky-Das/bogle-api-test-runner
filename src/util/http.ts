import axios, { AxiosResponse, AxiosRequestConfig } from "axios";

/**
 * HTTP utility functions for API requests
 */

export interface ApiResponse<T = any> {
  data: T;
  status: number;
  statusText: string;
  headers: Record<string, string>;
}

export interface ApiError {
  message: string;
  status?: number;
  code?: string;
  details?: any;
}

/**
 * Make a JSON HTTP request with error handling
 */
export async function jsonRequest<T = any>(
  url: string,
  options: AxiosRequestConfig = {}
): Promise<ApiResponse<T>> {
  try {
    const config: AxiosRequestConfig = {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...options.headers,
      },
      timeout: options.timeout || 12000, // 12 second default timeout
    };

    const response: AxiosResponse<T> = await axios(url, config);

    return {
      data: response.data,
      status: response.status,
      statusText: response.statusText,
      headers: response.headers as Record<string, string>,
    };
  } catch (error) {
    if (axios.isAxiosError(error)) {
      throw {
        message: error.message,
        status: error.response?.status,
        code: error.code,
        details: error.response?.data,
      } as ApiError;
    }
    throw {
      message: error instanceof Error ? error.message : "Unknown error",
      details: error,
    } as ApiError;
  }
}

/**
 * Helper for GET requests
 */
export async function get<T = any>(
  url: string,
  headers?: Record<string, string>
): Promise<ApiResponse<T>> {
  return jsonRequest<T>(url, { method: "GET", headers });
}

/**
 * Helper for POST requests
 */
export async function post<T = any>(
  url: string,
  data?: any,
  headers?: Record<string, string>
): Promise<ApiResponse<T>> {
  return jsonRequest<T>(url, { method: "POST", data, headers });
}

/**
 * Helper for Basic Auth header
 */
export function basicAuthHeader(username: string, password: string): string {
  return `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
}

/**
 * Helper for Bearer token header
 */
export function bearerAuthHeader(token: string): string {
  return `Bearer ${token}`;
}
