import { defineConfig, type Plugin } from "vite";
import path from "path";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const port = Number(process.env.PORT) || 20130;

const require = createRequire(import.meta.url);
const terragonLogoPath = require.resolve(
  "@workspace/brand-assets/terragon-logo.png",
);

function brandAssetsPlugin(): Plugin {
  return {
    name: "brand-assets",
    configureServer(server) {
      server.middlewares.use("/terragon-logo.png", (_req, res) => {
        res.setHeader("Content-Type", "image/png");
        res.end(readFileSync(terragonLogoPath));
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use("/terragon-logo.png", (_req, res) => {
        res.setHeader("Content-Type", "image/png");
        res.end(readFileSync(terragonLogoPath));
      });
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "terragon-logo.png",
        source: readFileSync(terragonLogoPath),
      });
    },
  };
}

export default defineConfig({
  root: path.resolve(import.meta.dirname),
  plugins: [brandAssetsPlugin()],
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: path.resolve(import.meta.dirname, "index.html"),
        overview: path.resolve(import.meta.dirname, "overview/index.html"),
        settings: path.resolve(import.meta.dirname, "settings/index.html"),
        webhooks: path.resolve(import.meta.dirname, "webhooks/index.html"),
        login: path.resolve(import.meta.dirname, "login/index.html"),
      },
    },
  },
  server: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
    proxy: {
      "/api": {
        target: "http://localhost:8080",
        changeOrigin: true,
      },
    },
  },
  preview: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
  },
});
