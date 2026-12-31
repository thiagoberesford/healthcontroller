import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  // loadEnv com prefixo "" para ler também VITE_BASE_PATH dos .env
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [react()],
    // sourcemaps públicos (repo público): permettent decodifier stacks minificados
    // nos erros reportados pelo error boundary
    build: { sourcemap: true },
    // base obrigatório para GitHub Pages (project site): /<nome-do-repo>/.
    // Se o repositório for renomeado, basta definir VITE_BASE_PATH=/<novo-nome>/
    // no frontend/.env.production — sem tocar no código.
    base: env.VITE_BASE_PATH || "/healthcontroller/",
    server: {
      proxy: {
        "/api": "http://localhost:8000",
      },
    },
  };
});
