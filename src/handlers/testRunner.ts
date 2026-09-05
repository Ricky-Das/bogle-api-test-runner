import { APIGatewayProxyHandler, APIGatewayProxyResult } from "aws-lambda";
import {
  SecretsManagerClient,
  GetSecretValueCommand,
} from "@aws-sdk/client-secrets-manager";
import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses";
import { get, post } from "@/util/http";
import { hmacSign } from "@/util/crypto";

/**
 * Integration Test Runner Lambda Handler
 *
 * This Lambda function runs comprehensive integration tests against the Bogle API:
 * 1. Creates a checkout session
 * 2. Validates session status
 * 3. Creates Finix identity and payment instrument
 * 4. Confirms payment
 * 5. Sends webhook notification
 * 6. Validates final payment status
 * 7. Sends email report
 */

interface TestConfig {
  apiBase: string;
  recipients: string[];
  finix: {
    apiBase: string;
    username: string;
    password: string;
  };
  webhook: {
    basicUser: string;
    basicPass: string;
    hmacSecret: string;
  };
}

interface TestStep {
  name: string;
  duration: number;
  success: boolean;
  error?: string;
}

interface TestResult {
  overall: "PASS" | "FAIL";
  duration: number;
  timestamp: string;
  steps: TestStep[];
  passedCount: number;
  totalCount: number;
}

const secrets = new SecretsManagerClient({ region: "us-east-1" });
const ses = new SESClient({ region: "us-east-1" });

export const handler: APIGatewayProxyHandler = async (
  event
): Promise<APIGatewayProxyResult> => {
  const startTime = Date.now();
  console.log("Starting Bogle API integration tests...");

  try {
    // Load configuration from Secrets Manager
    const config = await loadTestConfig();

    // Run integration tests
    const result = await runIntegrationTests(config);

    // Send email report
    await sendEmailReport(config, result);

    console.log(
      `Tests completed: ${result.overall} (${result.passedCount}/${result.totalCount} passed)`
    );

    return {
      statusCode: 200,
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        status: result.overall,
        duration: result.duration,
        passedCount: result.passedCount,
        totalCount: result.totalCount,
        timestamp: result.timestamp,
      }),
    };
  } catch (error) {
    console.error("Test runner failed:", error);

    const errorResult: TestResult = {
      overall: "FAIL",
      duration: Date.now() - startTime,
      timestamp: new Date().toISOString(),
      steps: [],
      passedCount: 0,
      totalCount: 0,
    };

    return {
      statusCode: 500,
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        status: "FAIL",
        error: error instanceof Error ? error.message : "Unknown error",
        timestamp: errorResult.timestamp,
      }),
    };
  }
};

async function loadTestConfig(): Promise<TestConfig> {
  const secretsArn = process.env.SECRETS_ARN;
  if (!secretsArn) {
    throw new Error("SECRETS_ARN environment variable is required");
  }

  console.log("Loading test configuration from Secrets Manager...");

  const command = new GetSecretValueCommand({
    SecretId: secretsArn,
  });

  const response = await secrets.send(command);

  if (!response.SecretString) {
    throw new Error("Secret value is empty");
  }

  const config = JSON.parse(response.SecretString) as TestConfig;

  // Allow environment variable overrides
  if (process.env.API_BASE) {
    config.apiBase = process.env.API_BASE;
  }

  if (process.env.RECIPIENTS) {
    config.recipients = process.env.RECIPIENTS.split(",").map((email) =>
      email.trim()
    );
  }

  console.log(
    `Configuration loaded. API base: ${config.apiBase.substring(0, 30)}...`
  );
  return config;
}

async function runIntegrationTests(config: TestConfig): Promise<TestResult> {
  const startTime = Date.now();
  const steps: TestStep[] = [];

  console.log("Starting integration test steps...");

  // Step 1: Create checkout session
  let sessionId: string;
  let sessionUrl: string;
  let amount: number;

  try {
    const stepStart = Date.now();
    console.log("Step 1: Creating checkout session...");

    const sessionResponse = await post(
      `${config.apiBase}/v1/checkout-sessions`,
      {
        amount: 2500, // $25.00
        currency: "USD",
        description: "Integration test payment",
      }
    );

    sessionId = sessionResponse.data.id;
    sessionUrl = sessionResponse.data.url;
    amount = sessionResponse.data.amount;

    steps.push({
      name: "create session",
      duration: Date.now() - stepStart,
      success: true,
    });

    console.log(`Session created: ${sessionId}`);
  } catch (error) {
    steps.push({
      name: "create session",
      duration: Date.now() - stepStart,
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    });

    return createFailedResult(steps, startTime);
  }

  // Step 2: Get session status (should be 'open')
  try {
    const stepStart = Date.now();
    console.log("Step 2: Checking session status...");

    const sessionResponse = await get(
      `${config.apiBase}/v1/checkout-sessions/${sessionId}`
    );

    if (sessionResponse.data.status !== "open") {
      throw new Error(
        `Expected status 'open', got '${sessionResponse.data.status}'`
      );
    }

    steps.push({
      name: "get session",
      duration: Date.now() - stepStart,
      success: true,
    });

    console.log("Session status confirmed: open");
  } catch (error) {
    steps.push({
      name: "get session",
      duration: Date.now() - stepStart,
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    });

    return createFailedResult(steps, startTime);
  }

  // Step 3: Create Finix identity
  let identityId: string;

  try {
    const stepStart = Date.now();
    console.log("Step 3: Creating Finix identity...");

    const identityData = {
      entity: {
        first_name: "Test",
        last_name: "User",
        email: "test@example.com",
        phone: "+14155551234",
        personal_address: {
          line1: "123 Test St",
          city: "San Francisco",
          region: "CA",
          postal_code: "94102",
          country: "USA",
        },
      },
    };

    const identityResponse = await post(
      `${config.finix.apiBase}/identities`,
      identityData,
      {
        Authorization: `Basic ${Buffer.from(
          `${config.finix.username}:${config.finix.password}`
        ).toString("base64")}`,
        "Finix-Version": "2018-01-01",
      }
    );

    identityId = identityResponse.data.id;

    steps.push({
      name: "finix identity",
      duration: Date.now() - stepStart,
      success: true,
    });

    console.log(`Identity created: ${identityId}`);
  } catch (error) {
    steps.push({
      name: "finix identity",
      duration: Date.now() - stepStart,
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    });

    return createFailedResult(steps, startTime);
  }

  // Step 4: Create Finix payment instrument (card token)
  let paymentInstrumentId: string;

  try {
    const stepStart = Date.now();
    console.log("Step 4: Creating Finix payment instrument...");

    const cardData = {
      name: "Test User",
      number: "4111111111111111", // Test card
      expiration_month: 12,
      expiration_year: 2025,
      security_code: "123",
      type: "PAYMENT_CARD",
      identity: identityId,
      address: {
        line1: "123 Test St",
        city: "San Francisco",
        region: "CA",
        postal_code: "94102",
        country: "USA",
      },
    };

    const instrumentResponse = await post(
      `${config.finix.apiBase}/payment_instruments`,
      cardData,
      {
        Authorization: `Basic ${Buffer.from(
          `${config.finix.username}:${config.finix.password}`
        ).toString("base64")}`,
        "Finix-Version": "2018-01-01",
      }
    );

    paymentInstrumentId = instrumentResponse.data.id;

    steps.push({
      name: "finix token",
      duration: Date.now() - stepStart,
      success: true,
    });

    console.log(`Payment instrument created: ${paymentInstrumentId}`);
  } catch (error) {
    steps.push({
      name: "finix token",
      duration: Date.now() - stepStart,
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    });

    return createFailedResult(steps, startTime);
  }

  // Step 5: Confirm payment
  try {
    const stepStart = Date.now();
    console.log("Step 5: Confirming payment...");

    const paymentData = {
      session_id: sessionId,
      payment_method: {
        type: "card",
        card_token: paymentInstrumentId,
        billing_postal_code: "94102",
      },
      amount: amount,
    };

    const paymentResponse = await post(
      `${config.apiBase}/v1/payments`,
      paymentData
    );

    if (paymentResponse.data.status !== "processing") {
      throw new Error(
        `Expected status 'processing', got '${paymentResponse.data.status}'`
      );
    }

    steps.push({
      name: "confirm payment",
      duration: Date.now() - stepStart,
      success: true,
    });

    console.log(`Payment confirmed: ${paymentResponse.data.id}`);
  } catch (error) {
    steps.push({
      name: "confirm payment",
      duration: Date.now() - stepStart,
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    });

    return createFailedResult(steps, startTime);
  }

  // Step 6: Send webhook notification
  try {
    const stepStart = Date.now();
    console.log("Step 6: Sending webhook notification...");

    const webhookPayload = {
      type: "transfer.succeeded",
      data: {
        object: {
          id: "TR_test_" + Date.now(),
          amount: amount,
          status: "succeeded",
          source: paymentInstrumentId,
        },
      },
      created_at: new Date().toISOString(),
      livemode: false,
    };

    const payloadString = JSON.stringify(webhookPayload);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    // Add authentication if configured
    if (config.webhook.basicUser && config.webhook.basicPass) {
      headers["Authorization"] = `Basic ${Buffer.from(
        `${config.webhook.basicUser}:${config.webhook.basicPass}`
      ).toString("base64")}`;
    }

    // Add HMAC signature if configured
    if (config.webhook.hmacSecret) {
      const signature = hmacSign(payloadString, config.webhook.hmacSecret);
      headers["X-Webhook-Signature"] = `sha256=${signature}`;
    }

    await post(
      `${config.apiBase}/v1/webhooks/processor`,
      webhookPayload,
      headers
    );

    steps.push({
      name: "webhook",
      duration: Date.now() - stepStart,
      success: true,
    });

    console.log("Webhook sent successfully");
  } catch (error) {
    steps.push({
      name: "webhook",
      duration: Date.now() - stepStart,
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    });

    return createFailedResult(steps, startTime);
  }

  // Step 7: Verify final payment status (should be 'paid')
  try {
    const stepStart = Date.now();
    console.log("Step 7: Verifying final payment status...");

    // Small delay to allow webhook processing
    await new Promise((resolve) => setTimeout(resolve, 1000));

    const sessionResponse = await get(
      `${config.apiBase}/v1/checkout-sessions/${sessionId}`
    );

    if (sessionResponse.data.status !== "paid") {
      throw new Error(
        `Expected final status 'paid', got '${sessionResponse.data.status}'`
      );
    }

    steps.push({
      name: "verify paid",
      duration: Date.now() - stepStart,
      success: true,
    });

    console.log("Payment status verified: paid");
  } catch (error) {
    steps.push({
      name: "verify paid",
      duration: Date.now() - stepStart,
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    });

    return createFailedResult(steps, startTime);
  }

  // All tests passed
  const passedCount = steps.filter((step) => step.success).length;
  const totalDuration = Date.now() - startTime;

  console.log(
    `All tests passed! ${passedCount}/${steps.length} in ${totalDuration}ms`
  );

  return {
    overall: "PASS",
    duration: totalDuration,
    timestamp: new Date().toISOString(),
    steps,
    passedCount,
    totalCount: steps.length,
  };
}

function createFailedResult(steps: TestStep[], startTime: number): TestResult {
  const passedCount = steps.filter((step) => step.success).length;

  console.log(`Tests failed: ${passedCount}/${steps.length} passed`);
  console.log("OVERALL_FAIL"); // For CloudWatch metric filter

  return {
    overall: "FAIL",
    duration: Date.now() - startTime,
    timestamp: new Date().toISOString(),
    steps,
    passedCount,
    totalCount: steps.length,
  };
}

async function sendEmailReport(
  config: TestConfig,
  result: TestResult
): Promise<void> {
  console.log("Sending email report...");

  const subject = `Bogle API Health: ${result.overall} (prod)`;
  const htmlBody = generateEmailHtml(result);

  const command = new SendEmailCommand({
    Source: "alerts@boglepay.com",
    Destination: {
      ToAddresses: config.recipients,
    },
    Message: {
      Subject: {
        Data: subject,
      },
      Body: {
        Html: {
          Data: htmlBody,
        },
      },
    },
  });

  try {
    await ses.send(command);
    console.log(`Email sent to ${config.recipients.length} recipients`);
  } catch (error) {
    console.error("Failed to send email:", error);
    // Don't fail the entire test run if email fails
  }
}

function generateEmailHtml(result: TestResult): string {
  const stepsList = result.steps
    .map((step) => {
      const status = step.success ? "OK" : "FAIL";
      const errorText = step.error ? ` (${step.error})` : "";
      return `<li>${step.name}: ${status} (${step.duration}ms)${errorText}</li>`;
    })
    .join("");

  const logGroupName = encodeURIComponent(
    "/aws/lambda/bogle-api-prod-testRunner"
  );
  const logsUrl = `https://console.aws.amazon.com/cloudwatch/home?region=us-east-1#logsV2:log-groups/log-group/${logGroupName}`;

  return `
<html>
<body>
<h3>Bogle API Health: ${result.overall} (prod)</h3>
<p>Run at: ${result.timestamp}</p>
<ul>
${stepsList}
</ul>
<p>Overall: ${result.passedCount}/${result.totalCount} passed in ${(
    result.duration / 1000
  ).toFixed(1)}s</p>
<p>Logs: <a href="${logsUrl}">CloudWatch</a></p>
</body>
</html>`.trim();
}
