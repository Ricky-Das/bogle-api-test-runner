#!/bin/bash

# Complete setup script for Bogle API Test Runner
# This script automates the entire deployment process

set -e

REGION="us-east-1"
ACCOUNT_ID="${1:?Usage: $0 <aws-account-id>}"
REPO_URL="${2:-https://github.com/bogle-pay/bogle-api-test-runner.git}"

echo "🚀 Bogle API Test Runner - Complete Setup"
echo "=========================================="
echo ""
echo "Account ID: $ACCOUNT_ID"
echo "Region: $REGION"
echo "Repository: $REPO_URL"
echo ""

# Check prerequisites
echo "📋 Checking prerequisites..."

# Check if AWS CLI is configured
aws sts get-caller-identity --region "$REGION" >/dev/null 2>&1 || {
  echo "❌ AWS CLI not configured. Please run 'aws configure' or 'aws sso login --profile bogle-sso'"
  exit 1
}

# Check if Node.js is installed
node --version >/dev/null 2>&1 || {
  echo "❌ Node.js not found. Please install Node.js 20+"
  exit 1
}

# Check if secrets file exists
if [ ! -f "test-runner-secret.json" ]; then
  echo "⚠️  test-runner-secret.json not found"
  echo "   Please copy test-runner-secret.example.json to test-runner-secret.json"
  echo "   and edit it with your actual configuration."
  echo ""
  echo "   cp test-runner-secret.example.json test-runner-secret.json"
  echo "   # Edit test-runner-secret.json with your values"
  echo ""
  read -p "Press Enter when ready to continue, or Ctrl+C to exit..."
fi

echo "✅ Prerequisites check complete"
echo ""

# Step 1: Install dependencies
echo "📦 Step 1: Installing dependencies..."
npm install
echo "✅ Dependencies installed"
echo ""

# Step 2: Run tests
echo "🧪 Step 2: Running unit tests..."
npm test
echo "✅ Unit tests passed"
echo ""

# Step 3: Create Secrets Manager secret
echo "🔐 Step 3: Creating Secrets Manager secret..."
aws secretsmanager create-secret \
  --name bogle/prod/test-runner \
  --secret-string file://test-runner-secret.json \
  --region "$REGION" 2>/dev/null && {
  echo "✅ Secret created successfully"
} || {
  echo "⚠️  Secret may already exist, attempting to update..."
  aws secretsmanager update-secret \
    --secret-id bogle/prod/test-runner \
    --secret-string file://test-runner-secret.json \
    --region "$REGION" && {
    echo "✅ Secret updated successfully"
  }
}

# Get secret ARN
SECRET_ARN=$(aws secretsmanager describe-secret \
  --secret-id bogle/prod/test-runner \
  --region "$REGION" \
  --query 'ARN' \
  --output text)

echo "Secret ARN: $SECRET_ARN"
echo ""

# Step 4: Set up SES
echo "📧 Step 4: Setting up SES identity..."
aws ses verify-email-identity \
  --email-address alerts@boglepay.com \
  --region "$REGION" 2>/dev/null && {
  echo "✅ SES verification request sent for alerts@boglepay.com"
  echo "   Please check your email and click the verification link"
} || {
  echo "⚠️  SES identity may already exist or verification already sent"
}
echo ""

# Step 5: Deploy Lambda function
echo "🚀 Step 5: Deploying Lambda function..."
export SECRETS_ARN="$SECRET_ARN"
npm run deploy
echo "✅ Lambda function deployed"
echo ""

# Step 6: Set up EventBridge schedule
echo "⏰ Step 6: Setting up EventBridge schedule..."
./scripts/setup-eventbridge.sh "$ACCOUNT_ID"
echo "✅ EventBridge schedule configured"
echo ""

# Step 7: Create CodeBuild project
echo "🏗️  Step 7: Creating CodeBuild project..."
./scripts/create-codebuild-project.sh "$ACCOUNT_ID" "$REPO_URL"
echo "✅ CodeBuild project created"
echo ""

# Step 8: Validate setup
echo "🔍 Step 8: Validating setup..."
./scripts/validate-setup.sh "$ACCOUNT_ID"
echo ""

# Step 9: Test the system
echo "🧪 Step 9: Testing the complete system..."
echo "Running integration test (this may take up to 60 seconds)..."

TEST_RESULT=$(npm run invoke-test 2>&1) && {
  echo "✅ Integration test completed successfully"
  echo "Check your email for the test report!"
} || {
  echo "⚠️  Integration test encountered issues:"
  echo "$TEST_RESULT"
  echo ""
  echo "This may be normal if:"
  echo "• SES identity is not yet verified"
  echo "• API endpoints are not yet available"
  echo "• Finix credentials need verification"
}

echo ""
echo "🎉 Setup Complete!"
echo "=================="
echo ""
echo "Your Bogle API Test Runner is now configured with:"
echo ""
echo "✅ Unit tests running on every build"
echo "✅ Integration tests running daily at 1 PM UTC"
echo "✅ Email reports sent to configured recipients"
echo "✅ CloudWatch logging and monitoring"
echo ""
echo "Key Resources:"
echo "• Lambda Function: bogle-api-prod-testRunner"
echo "• Secret: bogle/prod/test-runner"
echo "• EventBridge Rule: bogle-api-prod-testRunner-daily"
echo "• CodeBuild Project: bogle-api-unit-tests"
echo ""
echo "Next Steps:"
echo "1. ✅ Verify SES email identity (check your email)"
echo "2. 📧 Confirm you receive test report emails"
echo "3. 📊 Set up CloudWatch alarms (optional)"
echo "4. 🔧 Integrate with your CI/CD pipeline"
echo ""
echo "Useful Commands:"
echo "• Test manually: npm run invoke-test"
echo "• View logs: aws logs tail /aws/lambda/bogle-api-prod-testRunner --region $REGION"
echo "• Update secrets: aws secretsmanager update-secret --secret-id bogle/prod/test-runner --secret-string file://test-runner-secret.json"
echo "• Validate setup: ./scripts/validate-setup.sh"
echo ""
echo "🔗 Console Links:"
echo "• Lambda: https://console.aws.amazon.com/lambda/home?region=$REGION#/functions/bogle-api-prod-testRunner"
echo "• CloudWatch: https://console.aws.amazon.com/cloudwatch/home?region=$REGION#logsV2:log-groups/log-group/%2Faws%2Flambda%2Fbogle-api-prod-testRunner"
echo "• EventBridge: https://console.aws.amazon.com/events/home?region=$REGION#/rules"
echo "• CodeBuild: https://console.aws.amazon.com/codesuite/codebuild/projects?region=$REGION"
echo ""
echo "For support, check DEPLOYMENT.md and README.md for detailed troubleshooting."
