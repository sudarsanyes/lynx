import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const projectRoot = resolve(import.meta.dirname, "../..");
const environmentFiles = [
  resolve(projectRoot, "apps/web/.env.local"),
  resolve(projectRoot, "apps/api/.env.local"),
  resolve(projectRoot, ".env.local"),
];

for (const file of environmentFiles) {
  try { process.loadEnvFile(file); } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
}

const config = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabasePublishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
};

await writeFile(
  resolve(projectRoot, "apps/desktop/desktop-config.json"),
  `${JSON.stringify(config, null, 2)}\n`,
  { mode: 0o600 },
);
console.log("Prepared desktop build with public Supabase configuration.");
