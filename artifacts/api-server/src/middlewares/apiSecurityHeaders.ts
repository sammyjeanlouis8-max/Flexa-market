import helmet from "helmet";

// Narrow first-phase hardening. CSP is deployed separately as report-only.
// Existing cross-origin media, WebViews, payment/auth windows and TLS policy
// are not changed by this API-only middleware.
export const apiSecurityHeaders = helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: false,
  crossOriginResourcePolicy: false,
  originAgentCluster: false,
  referrerPolicy: false,
  strictTransportSecurity: false,
  xFrameOptions: false,
});
