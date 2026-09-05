#!/bin/bash

# Setup EventBridge schedule for daily test runs
# This script creates the EventBridge rule, Lambda permission, and target

set -e

REGION="us-east-1"
ACCOUNT_ID="${1:?Usage: $0 <aws-account-id>}"
RULE_NAME="bogle-api-prod-testRunner-daily"
FUNCTION_NAME="bogle-api-prod-testRunner"

echo "Setting up EventBridge schedule for daily test runs..."
echo "Account ID: $ACCOUNT_ID"
echo "Region: $REGION"

# Create the EventBridge rule
echo "Creating EventBridge rule..."
aws events put-rule \
  --name "$RULE_NAME" \
  --schedule-expression 'cron(0 13 * * ? *)' \
  --description "Daily Bogle API integration tests at 1 PM UTC" \
  --region "$REGION"

# Get the Lambda function ARN
echo "Getting Lambda function ARN..."
LAMBDA_ARN=$(aws lambda get-function \
  --function-name "$FUNCTION_NAME" \
  --query 'Configuration.FunctionArn' \
  --output text \
  --region "$REGION")

if [ -z "$LAMBDA_ARN" ]; then
  echo "Error: Lambda function $FUNCTION_NAME not found"
  exit 1
fi

echo "Lambda ARN: $LAMBDA_ARN"

# Add permission for EventBridge to invoke the Lambda
echo "Adding Lambda permission for EventBridge..."
aws lambda add-permission \
  --function-name "$FUNCTION_NAME" \
  --statement-id AllowEventBridgeDaily \
  --action lambda:InvokeFunction \
  --principal events.amazonaws.com \
  --source-arn "arn:aws:events:$REGION:$ACCOUNT_ID:rule/$RULE_NAME" \
  --region "$REGION" || echo "Permission may already exist"

# Create the target
echo "Creating EventBridge target..."
aws events put-targets \
  --rule "$RULE_NAME" \
  --targets "Id=1,Arn=$LAMBDA_ARN" \
  --region "$REGION"

echo "✅ EventBridge schedule setup complete!"
echo "The test runner will now execute daily at 1 PM UTC (13:00)"

# Verify the setup
echo ""
echo "Verifying setup..."
aws events describe-rule --name "$RULE_NAME" --region "$REGION" --query 'State' --output text
aws events list-targets-by-rule --rule "$RULE_NAME" --region "$REGION" --query 'Targets[0].Arn' --output text

echo "✅ Setup verification complete!"
