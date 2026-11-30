declare namespace Cloudflare {
  interface Env {
    TEST_DECLARED: { durable_objects: unknown; migrations: unknown; crons: string[] }
  }
}
