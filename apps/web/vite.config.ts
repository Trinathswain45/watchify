import { defineConfig } from "vite";

export default defineConfig({
  server: {
    host: true,
    port: 5173,
    proxy: {
      "/health": "http://localhost:8081",
      "/v1": "http://localhost:8081"
    }
  }
});
