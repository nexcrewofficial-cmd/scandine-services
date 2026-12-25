import dotenv from "dotenv";
dotenv.config();

export const config = {
  port: Number(process.env.PORT) || 8080,
  nodeEnv: process.env.NODE_ENV || "development",
  mongoUri: process.env.MONGO_URI || "mongodb://localhost:27017/scan-and-dine",
  serviceName: process.env.SERVICE_NAME || "ALL", // 'ALL' (unified) or 'AUTH', 'MENU', 'ORDERS', 'WS'

  redis: {
    host: process.env.REDIS_HOST || "127.0.0.1",
    port: Number(process.env.REDIS_PORT) || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
  },

  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN || "1d",
    customerExpiresIn: process.env.CUSTOMER_SESSION_EXPIRES_IN || "30d",
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d",
  },

  corsOrigins: (process.env.CORS_ORIGIN ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),

  logLevel: process.env.LOG_LEVEL || "info",

  billing: {
    baseUrl: process.env.BILLING_BASE_URL || "",
    timeoutMs: process.env.BILLING_TIMEOUT_MS || "10000",
    credentialEncryptionKey:
      process.env.BILLING_CREDENTIAL_ENCRYPTION_KEY || "",
    debug: process.env.BILLING_DEBUG === "true",
  },
};
