/**
 * Panel de claves: once per server process (each web replica), put the owner's keys from the panel on top of the
 * environment and refresh them every 30 s, so pages, server actions and API routes all read the keys in force.
 * Only in the Node.js runtime (the edge middleware never reads connector keys); Next removes this branch from the edge bundle.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./instrumentation-node");
  }
}
