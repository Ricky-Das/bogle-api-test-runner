#!/bin/bash

# Validation script to check if all components are properly set up
# This script verifies the deployment and configuration

set -e

REGION="us-east-1"
ACCOUNT_ID="${1:?Usage: $0 <aws-account-id>}"
FUNCTION_NAME="bogle-api-prod-testRunner"
SECRET_NAME="bogle/prod/test-runner"
RULE_NAME="bogle-api-prod-testRunner-daily"
PROJECT_NAME="bogle-api-unit-tests"

echo "🔍 Validating Bogle API Test Runner Setup"
echo "=========================================="
echo ""

# Check AWS CLI and credentials
echo "1. Checking AWS CLI configuration..."
aws sts get-caller-identity --region "$REGION" >/dev/null 2>&1 && echo "✅ AWS CLI configured" || { echo "❌ AWS CLI not configured"; exit 1; }

# Check Secrets Manager secret
echo ""
echo "2. Checking Secrets Manager secret..."
SECRET_ARN=$(aws secretsmanager describe-secret --secret-id "$SECRET_NAME" --region "$REGION" --query 'ARN' --output text 2>/dev/null) && {
  echo "✅ Secret exists: $SECRET_ARN"
} || {
  echo "❌ Secret not found: $SECRET_NAME"
  echo "   Run: npm run create-secrets"
}

# Check SES identity
echo ""
echo "3. Checking SES identity..."
aws ses get-identity-verification-attributes --identities alerts@boglepay.com --region "$REGION" --query 'VerificationAttributes."alerts@boglepay.com".VerificationStatus' --output text 2>/dev/null | grep -q "Success" && {
  echo "✅ SES identity verified: alerts@boglepay.com"
} || {
  echo "⚠️  SES identity not verified or not found"
  echo "   Run: npm run setup-ses"
}

# Check Lambda function
echo ""
echo "4. Checking Lambda function..."
LAMBDA_ARN=$(aws lambda get-function --function-name "$FUNCTION_NAME" --region "$REGION" --query 'Configuration.FunctionArn' --output text 2>/dev/null) && {
  echo "✅ Lambda function exists: $LAMBDA_ARN"
  
  # Check environment variables
  SECRETS_ARN_ENV=$(aws lambda get-function-configuration --function-name "$FUNCTION_NAME" --region "$REGION" --query 'Environment.Variables.SECRETS_ARN' --output text 2>/dev/null)
  if [ "$SECRETS_ARN_ENV" != "None" ] && [ -n "$SECRETS_ARN_ENV" ]; then
    echo "✅ SECRETS_ARN environment variable set"
  else
    echo "⚠️  SECRETS_ARN environment variable not set"
  fi
} || {
  echo "❌ Lambda function not found: $FUNCTION_NAME"
  echo "   Run: npm run deploy"
}

# Check EventBridge rule
echo ""
echo "5. Checking EventBridge rule..."
aws events describe-rule --name "$RULE_NAME" --region "$REGION" >/dev/null 2>&1 && {
  echo "✅ EventBridge rule exists: $RULE_NAME"
  
  # Check rule state
  RULE_STATE=$(aws events describe-rule --name "$RULE_NAME" --region "$REGION" --query 'State' --output text)
  if [ "$RULE_STATE" = "ENABLED" ]; then
    echo "✅ EventBridge rule is enabled"
  else
    echo "⚠️  EventBridge rule is not enabled (state: $RULE_STATE)"
  fi
  
  # Check targets
  TARGET_COUNT=$(aws events list-targets-by-rule --rule "$RULE_NAME" --region "$REGION" --query 'length(Targets)' --output text)
  if [ "$TARGET_COUNT" -gt 0 ]; then
    echo "✅ EventBridge rule has targets ($TARGET_COUNT)"
  else
    echo "⚠️  EventBridge rule has no targets"
  fi
} || {
  echo "❌ EventBridge rule not found: $RULE_NAME"
  echo "   Run: ./scripts/setup-eventbridge.sh"
}

# Check CodeBuild project
echo ""
echo "6. Checking CodeBuild project..."
aws codebuild batch-get-projects --names "$PROJECT_NAME" --region "$REGION" --query 'projects[0].name' --output text >/dev/null 2>&1 && {
  echo "✅ CodeBuild project exists: $PROJECT_NAME"
} || {
  echo "⚠️  CodeBuild project not found: $PROJECT_NAME"
  echo "   Run: ./scripts/create-codebuild-project.sh"
}

# Test Lambda function invocation
echo ""
echo "7. Testing Lambda function..."
if [ -n "$LAMBDA_ARN" ]; then
  echo "   Invoking Lambda function (this may take up to 60 seconds)..."
  INVOKE_RESULT=$(aws lambda invoke \
    --function-name "$FUNCTION_NAME" \
    --payload '{}' \
    --cli-binary-format raw-in-base64-out \
    /tmp/validation-test.json \
    --region "$REGION" 2>&1)
  
  if [ $? -eq 0 ]; then
    STATUS_CODE=$(echo "$INVOKE_RESULT" | jq -r '.StatusCode' 2>/dev/null)
    if [ "$STATUS_CODE" = "200" ]; then
      RESPONSE=$(cat /tmp/validation-test.json)
      TEST_STATUS=$(echo "$RESPONSE" | jq -r '.status' 2>/dev/null)
      if [ "$TEST_STATUS" = "PASS" ] || [ "$TEST_STATUS" = "FAIL" ]; then
        echo "✅ Lambda function executed successfully (status: $TEST_STATUS)"
      else
        echo "⚠️  Lambda function executed but returned unexpected status"
        echo "   Response: $RESPONSE"
      fi
    else
      echo "⚠️  Lambda function returned non-200 status code: $STATUS_CODE"
    fi
  else
    echo "❌ Lambda function invocation failed"
    echo "   Error: $INVOKE_RESULT"
  fi
  
  # Clean up
  rm -f /tmp/validation-test.json
else
  echo "❌ Cannot test Lambda function (not found)"
fi

# Summary
echo ""
echo "🎯 Validation Summary"
echo "===================="
echo ""
echo "Core Components:"
echo "• Secrets Manager: $([ -n "$SECRET_ARN" ] && echo "✅" || echo "❌")"
echo "• SES Identity: $(aws ses get-identity-verification-attributes --identities alerts@boglepay.com --region "$REGION" --query 'VerificationAttributes."alerts@boglepay.com".VerificationStatus' --output text 2>/dev/null | grep -q "Success" && echo "✅" || echo "⚠️ ")"
echo "• Lambda Function: $([ -n "$LAMBDA_ARN" ] && echo "✅" || echo "❌")"
echo "• EventBridge Rule: $(aws events describe-rule --name "$RULE_NAME" --region "$REGION" >/dev/null 2>&1 && echo "✅" || echo "❌")"
echo "• CodeBuild Project: $(aws codebuild batch-get-projects --names "$PROJECT_NAME" --region "$REGION" --query 'projects[0].name' --output text >/dev/null 2>&1 && echo "✅" || echo "⚠️ ")"
echo ""

if [ -n "$SECRET_ARN" ] && [ -n "$LAMBDA_ARN" ]; then
  echo "🎉 Core infrastructure is ready!"
  echo ""
  echo "Next steps:"
  echo "1. Verify you receive email reports"
  echo "2. Check CloudWatch logs for any issues"
  echo "3. Monitor daily automated runs"
  echo ""
  echo "Useful links:"
  echo "• CloudWatch Logs: https://console.aws.amazon.com/cloudwatch/home?region=$REGION#logsV2:log-groups/log-group/%2Faws%2Flambda%2F$FUNCTION_NAME"
  echo "• EventBridge Rules: https://console.aws.amazon.com/events/home?region=$REGION#/rules"
  echo "• CodeBuild Projects: https://console.aws.amazon.com/codesuite/codebuild/projects?region=$REGION"
else
  echo "❌ Setup is incomplete. Please address the issues above."
  echo ""
  echo "Quick fix commands:"
  echo "• npm run create-secrets"
  echo "• npm run deploy"
  echo "• ./scripts/setup-eventbridge.sh"
  echo "• ./scripts/create-codebuild-project.sh"
fi

echo ""
