import { resolve } from "node:path";
import { defineConfig } from "vite";

// Três páginas simples. Em desenvolvimento, /api vai para a API Python na porta 8000.
export default defineConfig({
  server: {
    port: 5173,
    proxy: { "/api": "http://localhost:8000" },
  },
  build: {
    rollupOptions: {
      input: {
        inicio: resolve(import.meta.dirname, "index.html"),
        enviar: resolve(import.meta.dirname, "enviar.html"),
        mentor: resolve(import.meta.dirname, "mentor.html"),
        aluno: resolve(import.meta.dirname, "aluno.html"),
      },
    },
  },
});
