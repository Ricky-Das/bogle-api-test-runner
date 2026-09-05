# Deployment Guide

This guide walks through the complete setup of the Bogle API test runner infrastructure.

## Prerequisites

1. **AWS CLI configured** with AdministratorAccess role
2. **AWS SSO profile**: `bogle-sso`
3. **Node.js 20+** installed
4. **Finix sandbox credentials** available
5. **Domain verification** for SES (alerts@boglepay.com)

## Step-by-Step Deployment

### 1. Initial Setup

```bash
# Clone and setup the project
git clone <repository-url>
cd bogle-api-test-runner

# Install dependencies
npm install

# Run unit tests to verify setup
npm test
```

### 2. Configure Secrets

```bash
# Copy the example and edit with real values
cp test-runner-secret.example.json test-runner-secret.json

# Edit test-runner-secret.json with:
# - Your API Gateway URL
# - Email recipients
# - Finix sandbox credentials
# - Webhook authentication details (if any)
```

### 3. Set Up SES Email Identity

```bash
# Verify the sender email (if not already done)
aws ses verify-email-identity \
  --email-address alerts@boglepay.com \
  --region us-east-1 \
  --profile bogle-sso

# For production use, verify the domain instead:
# aws ses verify-domain-identity --domain boglepay.com --region us-east-1
```

**Important**: Complete the email/domain verification process before proceeding.

### 4. Create Secrets Manager Secret

```bash
# Create the secret with your configuration
aws secretsmanager create-secret \
  --name bogle/prod/test-runner \
  --secret-string file://test-runner-secret.json \
  --region us-east-1 \
  --profile bogle-sso

# Get the secret ARN for later use
SECRET_ARN=$(aws secretsmanager describe-secret \
  --secret-id bogle/prod/test-runner \
  --region us-east-1 \
  --profile bogle-sso \
  --query 'ARN' \
  --output text)

echo "Secret ARN: $SECRET_ARN"
```

### 5. Deploy the Lambda Function

```bash
# Set the secrets ARN environment variable
export SECRETS_ARN="$SECRET_ARN"

# Deploy using Serverless Framework
npm run deploy

# Verify deployment
aws lambda get-function \
  --function-name bogle-api-prod-testRunner \
  --region us-east-1 \
  --profile bogle-sso
```

### 6. Test the Lambda Function

```bash
# Test manual invocation
npm run invoke-test

# Or using AWS CLI
aws lambda invoke \
  --function-name bogle-api-prod-testRunner \
  --payload '{}' \
  --cli-binary-format raw-in-base64-out \
  /tmp/test-result.json \
  --region us-east-1 \
  --profile bogle-sso

cat /tmp/test-result.json
```

### 7. Set Up EventBridge Daily Schedule

```bash
# Run the setup script
./scripts/setup-eventbridge.sh 123456789012

# Or manually:
# Create the rule
aws events put-rule \
  --name bogle-api-prod-testRunner-daily \
  --schedule-expression 'cron(0 13 * * ? *)' \
  --region us-east-1 \
  --profile bogle-sso

# Get Lambda ARN
LAMBDA_ARN=$(aws lambda get-function \
  --function-name bogle-api-prod-testRunner \
  --query 'Configuration.FunctionArn' \
  --output text \
  --region us-east-1 \
  --profile bogle-sso)

# Add permission
aws lambda add-permission \
  --function-name bogle-api-prod-testRunner \
  --statement-id AllowEventBridgeDaily \
  --action lambda:InvokeFunction \
  --principal events.amazonaws.com \
  --source-arn arn:aws:events:us-east-1:123456789012:rule/bogle-api-prod-testRunner-daily \
  --region us-east-1 \
  --profile bogle-sso

# Create target
aws events put-targets \
  --rule bogle-api-prod-testRunner-daily \
  --targets "Id=1,Arn=$LAMBDA_ARN" \
  --region us-east-1 \
  --profile bogle-sso
```

### 8. Create CodeBuild Project for Unit Tests

```bash
# Run the setup script (replace with your repo URL)
./scripts/create-codebuild-project.sh 123456789012 https://github.com/your-org/bogle-api-test-runner.git

# Test the build
aws codebuild start-build \
  --project-name bogle-api-unit-tests \
  --region us-east-1 \
  --profile bogle-sso
```

### 9. Set Up Post-Deploy Trigger (Optional)

For CodePipeline integration:

```yaml
# Add to your pipeline CloudFormation template
PostDeployTests:
  Type: AWS::CodePipeline::Pipeline::Stage
  Properties:
    Actions:
      - Name: RunIntegrationTests
        ActionTypeId:
          Category: Invoke
          Owner: AWS
          Provider: Lambda
          Version: "1"
        Configuration:
          FunctionName: bogle-api-prod-testRunner
        RunOrder: 1
```

Or for CloudFormation stack change trigger:

```bash
# Create EventBridge rule for stack updates
aws events put-rule \
  --name bogle-api-prod-postDeploy \
  --event-pattern '{
    "source": ["aws.cloudformation"],
    "detail-type": ["CloudFormation Stack Status Change"],
    "detail": {
      "status-details": {
        "status": ["UPDATE_COMPLETE"]
      },
      "stack-name": ["bogle-api-prod"]
    }
  }' \
  --region us-east-1 \
  --profile bogle-sso

# Add permission and target (similar to daily schedule)
```

### 10. Optional: Set Up Monitoring

```bash
# Create CloudWatch metric filter for failures
aws logs put-metric-filter \
  --log-group-name /aws/lambda/bogle-api-prod-testRunner \
  --filter-name TestFailures \
  --filter-pattern "OVERALL_FAIL" \
  --metric-transformations \
    metricName=TestRunnerFailures,metricNamespace=Bogle/API,metricValue=1 \
  --region us-east-1 \
  --profile bogle-sso

# Create alarm for test failures
aws cloudwatch put-metric-alarm \
  --alarm-name "Bogle-API-Test-Failures" \
  --alarm-description "Alert when API integration tests fail" \
  --metric-name TestRunnerFailures \
  --namespace Bogle/API \
  --statistic Sum \
  --period 86400 \
  --threshold 1 \
  --comparison-operator GreaterThanOrEqualToThreshold \
  --evaluation-periods 1 \
  --region us-east-1 \
  --profile bogle-sso
```

## Verification Checklist

After deployment, verify:

- [ ] Unit tests pass locally: `npm test`
- [ ] Lambda function deploys successfully
- [ ] Manual Lambda invocation works: `npm run invoke-test`
- [ ] Email report is received
- [ ] EventBridge rule is active
- [ ] CodeBuild project can be triggered
- [ ] CloudWatch logs are being written
- [ ] SES sender identity is verified

## Resource Summary

After deployment, you'll have:

1. **Lambda Function**: `bogle-api-prod-testRunner`
2. **Secrets Manager**: `bogle/prod/test-runner`
3. **EventBridge Rule**: `bogle-api-prod-testRunner-daily`
4. **CodeBuild Project**: `bogle-api-unit-tests`
5. **CloudWatch Log Group**: `/aws/lambda/bogle-api-prod-testRunner`
6. **SES Identity**: `alerts@boglepay.com`

## URLs and ARNs

| Resource         | ARN/URL                                                                                                                                                 |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lambda Function  | `arn:aws:lambda:us-east-1:123456789012:function:bogle-api-prod-testRunner`                                                                              |
| Secrets Manager  | `arn:aws:secretsmanager:us-east-1:123456789012:secret:bogle/prod/test-runner-*`                                                                         |
| EventBridge Rule | `arn:aws:events:us-east-1:123456789012:rule/bogle-api-prod-testRunner-daily`                                                                            |
| CloudWatch Logs  | [Console Link](https://console.aws.amazon.com/cloudwatch/home?region=us-east-1#logsV2:log-groups/log-group/%2Faws%2Flambda%2Fbogle-api-prod-testRunner) |

## Troubleshooting

### Common Issues

1. **Lambda deployment fails**

   - Check IAM permissions
   - Verify SECRETS_ARN environment variable is set
   - Ensure Secrets Manager secret exists

2. **Email not sending**

   - Verify SES identity is confirmed
   - Check if SES is in sandbox mode
   - Verify recipient emails are verified (if in sandbox)

3. **Integration tests fail**

   - Check API endpoints are accessible
   - Verify Finix credentials in secrets
   - Review CloudWatch logs for detailed errors

4. **EventBridge not triggering**
   - Verify rule is enabled
   - Check Lambda permissions for EventBridge
   - Confirm target is correctly configured

### Useful Commands

```bash
# View recent logs
aws logs tail /aws/lambda/bogle-api-prod-testRunner --region us-east-1 --profile bogle-sso

# Test EventBridge rule manually
aws events put-events \
  --entries Source=manual,DetailType=test,Detail='{}' \
  --region us-east-1 \
  --profile bogle-sso

# Update Lambda environment variables
aws lambda update-function-configuration \
  --function-name bogle-api-prod-testRunner \
  --environment Variables='{SECRETS_ARN=your-new-arn}' \
  --region us-east-1 \
  --profile bogle-sso

# Update secrets
aws secretsmanager update-secret \
  --secret-id bogle/prod/test-runner \
  --secret-string file://test-runner-secret.json \
  --region us-east-1 \
  --profile bogle-sso
```

## Security Notes

- All sensitive data is stored in Secrets Manager
- Lambda uses least-privilege IAM permissions
- HMAC signatures verify webhook authenticity
- CloudTrail logs all resource changes
- No credentials are logged (only prefixes for debugging)

## Cost Estimate

Monthly costs (approximate):

- Lambda: $0.50 (daily runs + occasional manual)
- CodeBuild: $2.00 (depends on commit frequency)
- Secrets Manager: $0.40 (1 secret)
- SES: $0.10 (minimal email volume)
- EventBridge: $0.05 (daily schedule)

**Total: ~$3-5/month**
