import { createApp } from "./app";
import { config } from "./config/env";
import { db } from "./db/sqlite";

const app = createApp();

const server = app.listen(config.port, () => {
  console.log(`QueueSmart backend running at http://localhost:${config.port}`);
});

function shutdown(signal: string): void {
  console.log(`${signal} received. Shutting down QueueSmart...`);

  server.close((error) => {
    if (error) {
      console.error("Error closing HTTP server:", error);
      process.exitCode = 1;
    }

    try {
      db.close();
      console.log("Database connection closed.");
    } catch (dbError) {
      console.error("Error closing database:", dbError);
      process.exitCode = 1;
    }
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
