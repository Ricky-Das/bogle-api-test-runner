// Jest setup file for common test configuration
import nock from "nock";

// Disable real HTTP requests in tests
beforeAll(() => {
  nock.disableNetConnect();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

// Set test environment variables
process.env.NODE_ENV = "test";
