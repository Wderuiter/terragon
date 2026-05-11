import { defineConfig } from "vitest/config";
import { readFileSync } from "node:fs";

export default defineConfig({
  plugins: [
    {
      name: "png-as-dataurl",
      enforce: "pre",
      load(id) {
        const clean = id.split("?")[0];
        if (clean.endsWith(".png")) {
          const buf = readFileSync(clean);
          return `export default ${JSON.stringify(`data:image/png;base64,${buf.toString("base64")}`)};`;
        }
        return null;
      },
    },
  ],
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
