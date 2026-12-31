import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default {
  root: __dirname,
  base: "/echo-heist/",
  server: { allowedHosts: true },
  css: {
    postcss: {},
  },
  build: {
    outDir: path.join(__dirname, "dist"),
    emptyOutDir: true,
  },
};
