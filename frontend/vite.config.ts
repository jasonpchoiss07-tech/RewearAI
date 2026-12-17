import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const backendProxy = {
  "/api": {
    target: "http://127.0.0.1:8000",
    changeOrigin: true,
  },
  "/health": {
    target: "http://127.0.0.1:8000",
    changeOrigin: true,
  },
  "/docs": {
    target: "http://127.0.0.1:8000",
    changeOrigin: true,
  },
  "/redoc": {
    target: "http://127.0.0.1:8000",
    changeOrigin: true,
  },
  "/openapi.json": {
    target: "http://127.0.0.1:8000",
    changeOrigin: true,
  },
};

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5175,
    strictPort: true,
    proxy: backendProxy,
  },
  preview: {
    port: 5175,
    strictPort: true,
    proxy: backendProxy,
  },
});
