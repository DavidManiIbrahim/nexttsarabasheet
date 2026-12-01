import { createFileRoute } from "@tanstack/react-router";

/**
 * /api/* — the MongoDB-backed REST API (src/server/api.ts). The server module is
 * imported lazily so the MongoDB driver never reaches the client bundle.
 */
async function handle({ request, params }: { request: Request; params: { _splat?: string } }) {
  const { handleApi } = await import("@/server/api");
  return handleApi(request, params._splat ?? "");
}

export const Route = createFileRoute("/api/$")({
  server: {
    handlers: {
      GET: handle,
      POST: handle,
      PUT: handle,
      DELETE: handle,
    },
  },
});
