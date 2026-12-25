import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // sourcemaps públicos (repo público): permettent decodificar stacks minificados
  // nos erros reportados pelo error boundary
  build: { sourcemap: true },
  // base obrigatório para GitHub Pages (repo: healthcontroller)
  base: "/healthcontroller/",
  server: {
    proxy: {
      "/api": "http://localhost:8000",
    },
  },
});
