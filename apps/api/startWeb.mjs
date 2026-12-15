process.env.NODE_ENV ??= "production";

const { startLynxApi } = await import("./dist/server.js");
await startLynxApi();
