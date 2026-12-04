import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // The token and contrast tests read the real CSS variables from index.css.
    css: { include: [/index\.css/] },
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
