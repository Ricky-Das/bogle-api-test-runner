# Bogle API Test Runner

A comprehensive AWS-native test suite for the Bogle API that runs unit tests on every commit and integration tests on daily schedules and after deployments.

## Architecture

- **Unit Tests**: Jest + CodeBuild for fast feedback on core logic
- **Integration Tests**: Lambda function that tests the full API flow
- **Reporting**: HTML email reports via SES
- **Scheduling**: EventBridge for daily runs and post-deploy triggers
- **Configuration**: Secrets Manager for secure credential storage

## Setup Instructions

### Prerequisites

- AWS CLI configured with appropriate permissions
- Node.js 20+
- Valid Finix sandbox credentials
- Domain-verified SES sender identity

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Secrets

Copy the example secrets file and update with your actual values:

```bash
cp test-runner-secret.example.json test-runner-secret.json
# Edit test-runner-secret.json with your actual credentials
```

### 3. Set Up AWS Resources

#### Create SES Identity (if not already done)

```bash
npm run setup-ses
# Follow DNS verification steps for domain verification
```

#### Create Secrets Manager Secret

```bash
npm run create-secrets
```

### 4. Deploy the Lambda Function

```bash
# Set the secrets ARN (replace with your actual ARN)
export SECRETS_ARN="arn:aws:secretsmanager:us-east-1:123456789012:secret:bogle/prod/test-runner-xxxxxx"

# Deploy the function
npm run deploy
```

### 5. Set Up CodeBuild Project

Create a CodeBuild project with these settings:

- **Project name**: `bogle-api-unit-tests`
- **Source**: Your repository
- **Buildspec**: Use the included `buildspec.yml`
- **Environment**:
  - Runtime: nodejs:20
  - Compute: BUILD_GENERAL1_SMALL
- **Service Role**: With CloudWatch logs permissions

### 6. Create EventBridge Schedule

```bash
# Create daily schedule (1 PM UTC)
aws events put-rule \
  --name bogle-api-prod-testRunner-daily \
  --schedule-expression 'cron(0 13 * * ? *)' \
  --region us-east-1

# Get the Lambda function ARN
LAMBDA_ARN=$(aws lambda get-function --function-name bogle-api-prod-testRunner --query 'Configuration.FunctionArn' --output text --region us-east-1)

# Add Lambda permission
aws lambda add-permission \
  --function-name bogle-api-prod-testRunner \
  --statement-id AllowEventBridgeDaily \
  --action lambda:InvokeFunction \
  --principal events.amazonaws.com \
  --source-arn arn:aws:events:us-east-1:123456789012:rule/bogle-api-prod-testRunner-daily \
  --region us-east-1

# Create the target
aws events put-targets \
  --rule bogle-api-prod-testRunner-daily \
  --targets "Id"="1","Arn"="$LAMBDA_ARN" \
  --region us-east-1
```

## Usage

### Running Unit Tests

```bash
# Run tests locally
npm test

# Run tests in CI mode (with JUnit output)
npm run test:ci
```

### Running Integration Tests

```bash
# Manual invocation
npm run invoke-test

# Or using AWS CLI
aws lambda invoke \
  --function-name bogle-api-prod-testRunner \
  --payload '{}' \
  --cli-binary-format raw-in-base64-out \
  /tmp/test-runner-output.json \
  --region us-east-1 && cat /tmp/test-runner-output.json
```

### Integration Test Flow

The integration test runner performs these steps:

1. **Create checkout session** - POST `/v1/checkout-sessions`
2. **Verify session status** - GET `/v1/checkout-sessions/{id}` (expect: open)
3. **Create Finix identity** - POST to Finix `/identities`
4. **Create payment instrument** - POST to Finix `/payment_instruments`
5. **Confirm payment** - POST `/v1/payments` (expect: processing)
6. **Send webhook** - POST `/v1/webhooks/processor` with HMAC
7. **Verify final status** - GET `/v1/checkout-sessions/{id}` (expect: paid)

Each step is timed and reported in the email summary.

## Configuration

### Environment Variables

- `SECRETS_ARN`: ARN of the Secrets Manager secret (required)
- `API_BASE`: Override API base URL (optional)
- `RECIPIENTS`: Override email recipients (comma-separated, optional)

### Secrets Manager Configuration

The secret contains:

```json
{
  "apiBase": "https://your-api-gateway-url",
  "recipients": ["email1@example.com", "email2@example.com"],
  "finix": {
    "apiBase": "https://finix.sandbox-payments-api.com",
    "username": "your-finix-username",
    "password": "your-finix-password"
  },
  "webhook": {
    "basicUser": "optional-basic-auth-user",
    "basicPass": "optional-basic-auth-pass",
    "hmacSecret": "optional-hmac-secret"
  }
}
```

## Monitoring

### CloudWatch

- **Log Group**: `/aws/lambda/bogle-api-prod-testRunner`
- **Metrics**: Custom metric filters can be added for failed runs
- **Alarms**: Set up alarms on error patterns like "OVERALL_FAIL"

### Email Reports

Test results are automatically emailed in HTML format showing:

- Overall PASS/FAIL status
- Individual step timings and results
- Total duration and timestamp
- Direct link to CloudWatch logs

### Example Email Report

```
Bogle API Health: PASS (prod)
Run at: 2025-09-24T18:05:00Z

• create session: OK (380ms)
• get session: OK (120ms)
• finix identity: OK (220ms)
• finix token: OK (210ms)
• confirm payment: OK (420ms)
• webhook: OK (180ms)
• verify paid: OK (95ms)

Overall: 7/7 passed in 1.7s
Logs: [CloudWatch Link]
```

## Troubleshooting

### Common Issues

1. **"SECRETS_ARN not found"**

   - Ensure the environment variable is set during deployment
   - Verify the secret exists and the Lambda has permission to read it

2. **"SES email sending failed"**

   - Verify sender identity is verified in SES
   - Check if SES is in sandbox mode and recipients are verified
   - Request production access for SES if needed

3. **"Finix API errors"**

   - Verify credentials in Secrets Manager
   - Check Finix API status page
   - Ensure using sandbox URLs for testing

4. **"Webhook verification failed"**
   - Confirm HMAC secret matches between test runner and API
   - Check Basic Auth credentials if configured

### Debugging

1. Check CloudWatch logs for detailed error messages
2. Run the Lambda function manually with test payload
3. Verify AWS permissions and network connectivity
4. Test individual API endpoints manually

## Cost Optimization

- **Lambda**: Only runs daily + post-deploy (minimal cost)
- **CodeBuild**: Uses cached node_modules for faster builds
- **SES**: Minimal email volume
- **Secrets Manager**: Single secret with all configuration

Estimated monthly cost: < $5 for typical usage patterns.

## Security

- All credentials stored in Secrets Manager
- Lambda uses least-privilege IAM permissions
- HMAC signature verification for webhook security
- CloudTrail logging for audit trail
- No secrets logged (only prefixes for debugging)
