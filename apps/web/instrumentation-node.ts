import { createVaultRuntime } from "@evolvix/db";

const vault = createVaultRuntime();
const apply = () => vault.apply().catch((e: unknown) => console.error(`claves del panel: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`));
await apply();
setInterval(() => void apply(), 30_000).unref?.();
