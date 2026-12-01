// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  vite: {
    plugins: [
      {
        // The MongoDB driver's URL lib (tr46) imports "punycode/" (trailing
        // slash). The Cloudflare build aliases "punycode" to unenv's shim and
        // keeps the slash ("…/punycode.mjs/"), which can't load. Drop the slash.
        name: "punycode-trailing-slash",
        enforce: "pre",
        resolveId(id, importer) {
          if (id === "punycode/" || /\/punycode\.mjs\/$/.test(id)) {
            return this.resolve(id.slice(0, -1), importer, { skipSelf: true });
          }
        },
      },
    ],
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
