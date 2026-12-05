import Fastify from "fastify";

const app = Fastify({ logger: true });

app.get("/api/health", async () => ({
  status: "ok",
  service: "lynx-api",
}));

const start = async () => {
  const port = Number(process.env.PORT ?? 3001);

  try {
    await app.listen({ host: "0.0.0.0", port });
  } catch (error) {
    app.log.error(error);
    process.exitCode = 1;
  }
};

void start();