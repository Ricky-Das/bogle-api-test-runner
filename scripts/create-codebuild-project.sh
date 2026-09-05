#!/bin/bash

# Create CodeBuild project for unit tests
# This script creates the CodeBuild project with the correct permissions

set -e

REGION="us-east-1"
ACCOUNT_ID="${1:?Usage: $0 <aws-account-id> <github-repository-url>}"
PROJECT_NAME="bogle-api-unit-tests"
REPO_URL="${2:-https://github.com/your-org/bogle-api-test-runner.git}"

echo "Creating CodeBuild project for unit tests..."
echo "Project name: $PROJECT_NAME"
echo "Repository: $REPO_URL"
echo "Region: $REGION"

# Create service role for CodeBuild
ROLE_NAME="CodeBuildServiceRole-$PROJECT_NAME"
TRUST_POLICY=$(cat << EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Service": "codebuild.amazonaws.com"
      },
      "Action": "sts:AssumeRole"
    }
  ]
}
EOF
)

echo "Creating IAM role for CodeBuild..."
ROLE_ARN=$(aws iam create-role \
  --role-name "$ROLE_NAME" \
  --assume-role-policy-document "$TRUST_POLICY" \
  --query 'Role.Arn' \
  --output text \
  --region "$REGION" 2>/dev/null || aws iam get-role --role-name "$ROLE_NAME" --query 'Role.Arn' --output text --region "$REGION")

# Attach necessary policies
echo "Attaching policies to IAM role..."
aws iam attach-role-policy \
  --role-name "$ROLE_NAME" \
  --policy-arn "arn:aws:iam::aws:policy/CloudWatchLogsFullAccess" \
  --region "$REGION" || echo "Policy may already be attached"

# Create the CodeBuild project
PROJECT_CONFIG=$(cat << EOF
{
  "name": "$PROJECT_NAME",
  "description": "Unit tests for Bogle API",
  "source": {
    "type": "GITHUB",
    "location": "$REPO_URL",
    "buildspec": "buildspec.yml"
  },
  "artifacts": {
    "type": "NO_ARTIFACTS"
  },
  "environment": {
    "type": "LINUX_CONTAINER",
    "image": "aws/codebuild/amazonlinux2-x86_64-standard:5.0",
    "computeType": "BUILD_GENERAL1_SMALL",
    "privilegedMode": false
  },
  "serviceRole": "$ROLE_ARN",
  "timeoutInMinutes": 10,
  "badgeEnabled": false,
  "cache": {
    "type": "LOCAL",
    "modes": ["LOCAL_CUSTOM_CACHE"]
  }
}
EOF
)

echo "Creating CodeBuild project..."
aws codebuild create-project \
  --cli-input-json "$PROJECT_CONFIG" \
  --region "$REGION" || echo "Project may already exist"

echo "✅ CodeBuild project setup complete!"
echo "Project name: $PROJECT_NAME"
echo "Console URL: https://console.aws.amazon.com/codesuite/codebuild/projects/$PROJECT_NAME/details?region=$REGION"

# Verify the project
echo ""
echo "Verifying project..."
aws codebuild batch-get-projects --names "$PROJECT_NAME" --region "$REGION" --query 'projects[0].name' --output text

echo "✅ Setup verification complete!"
echo ""
echo "To trigger a test build:"
echo "aws codebuild start-build --project-name $PROJECT_NAME --region $REGION"
