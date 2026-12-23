import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv, type Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { siteFiles } from "./src/config/site-files";

/**
 * Serves and emits the manifest, robots.txt and sitemap.xml with absolute URLs on the app origin.
 *
 * @remarks
 * Files in `public` are copied as they are, so a file that names the origin has to be generated.
 */
function siteFilesPlugin(appOrigin: string): Plugin {
  const files = siteFiles(appOrigin);
  return {
    name: "mediwise-site-files",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const body = req.url && files[req.url];
        if (!body) return next();
        res.end(body);
      });
    },
    generateBundle() {
      for (const [path, source] of Object.entries(files)) {
        this.emitFile({ type: "asset", fileName: path.slice(1), source });
      }
    },
  };
}

/**
 * Writes the build version and the shell file list at the top of `sw.js`.
 *
 * @remarks
 * Every asset name holds a content hash, so a deploy that changes any file changes `sw.js`. The browser then installs a new worker with a new cache.
 */
function serviceWorkerPlugin(): Plugin {
  return {
    name: "mediwise-service-worker",
    apply: "build",
    writeBundle({ dir = "dist" }, bundle) {
      const names = Object.keys(bundle)
        .filter((name) => name !== "index.html" && !name.endsWith(".map") && !name.startsWith("."))
        .sort();
      const html = bundle["index.html"];
      const version = createHash("sha256")
        .update(names.join("\n"))
        .update(html?.type === "asset" ? html.source : "")
        .digest("hex")
        .slice(0, 12);
      const files = ["/", ...names.map((name) => `/${name}`)];
      const worker = readFileSync(new URL("./public/sw.js", import.meta.url), "utf8");
      writeFileSync(
        join(dir, "sw.js"),
        `self.mediwiseBuild = ${JSON.stringify({ version, files })};\n${worker}`,
      );
    },
  };
}

/** Vite copies public/sw.js even when the service worker plugin is absent. */
function nativePlugin(): Plugin {
  return {
    name: "mediwise-native",
    apply: "build",
    transformIndexHtml(html) {
      return html
        .replace(/<link\s+rel="manifest"[^>]*>/, "")
        .replace("<head>", '<head>\n    <script src="/native-bridge.js"></script>');
    },
    writeBundle({ dir = "dist-native" }) {
      rmSync(join(dir, "sw.js"), { force: true });
    },
  };
}

/**
 * Forces the test mode in Vitest when the shell exports `NODE_ENV=production`.
 *
 * @remarks
 * A production NODE_ENV makes Vite skip the `development` export of workspace packages and loads React without `act`.
 */
function forceTestNodeEnv(mode: string) {
  if (mode === "test") process.env.NODE_ENV = "test";
}

/**
 * Caps Vitest at 3 workers on a laptop and keeps the Vitest default in CI.
 *
 * @remarks
 * Two `pnpm check` runs at once on an 8 GB Mac start up to 28 workers on 8 cores, and page tests then pass their timeout.
 */
function testWorkers() {
  return process.env.CI ? undefined : 3;
}

export default defineConfig(({ mode }) => {
  forceTestNodeEnv(mode);
  const native = mode === "native";
  const appOrigin = new URL(
    loadEnv(mode, import.meta.dirname, "VITE_").VITE_APP_ORIGIN || "http://localhost:5173",
  ).origin;
  return {
    build: { outDir: native ? "dist-native" : "dist" },
    plugins: [
      tanstackRouter({ target: "react", autoCodeSplitting: true }),
      react(),
      tailwindcss(),
      ...(native ? [nativePlugin()] : [siteFilesPlugin(appOrigin), serviceWorkerPlugin()]),
    ],
    define: { "import.meta.env.VITE_APP_ORIGIN": JSON.stringify(appOrigin) },
    resolve: {
      alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    },
    test: {
      maxWorkers: testWorkers(),
      setupFiles: ["./src/test/setup.ts"],
      env: { VITE_SUPABASE_URL: "http://localhost:54321", VITE_SUPABASE_ANON_KEY: "test" },
    },
  };
});
