/**
 * pnpm marketplaces:demo [--at=ISO] [--json] — connectors in action over the SANDBOX listings
 * (recorded responses through the real SP-API / TikTok Shop / Walmart clients; LIVE with EVOLVIX_MODE=LIVE).
 */
import { SANDBOX_CANDIDATES } from "@evolvix/gatekeeper";
import { createMarketplaceGateway, SANDBOX_LISTINGS, type ListingRef } from "../src/index.js";

const atArg = process.argv.find((a) => a.startsWith("--at="))?.slice(5);
const at = atArg ? new Date(atArg) : new Date();
const { gateway, replay } = createMarketplaceGateway(process.env, { clock: () => at });
const listings: ListingRef[] = SANDBOX_LISTINGS.map((l, i) => {
  const c = SANDBOX_CANDIDATES.find((x) => x.id === l.candidateId)!;
  return { listingId: `demo_${i}`, productId: c.id, productName: c.product.name, marketplace: l.marketplace, externalId: l.externalId,
    sellingPrice: c.markets.find((m) => m.marketplace === l.marketplace)!.sellingPrice, categoryPath: c.product.category, dimensions: c.product.dimensions };
});

const out = [];
for (const l of listings) out.push(await gateway.sync(l));
if (process.argv.includes("--json")) {
  console.log(JSON.stringify(out, null, 2));
} else {
  console.log(`Conectores (${at.toISOString()}):`);
  for (const s of gateway.status()) console.log(`  ${s.channel.padEnd(22)} ${s.mode.padEnd(12)} ${s.detail}`);
  for (const s of out) {
    const o = s.observation;
    const f = s.fees;
    console.log(`\n${s.listing.productName} · ${s.listing.marketplace} · ${s.listing.externalId}`);
    if (o) console.log(`  mercado: precio ${o.price ?? "—"} ${o.currency} · mínimo ${o.lowestPrice ?? "—"} · ofertas ${o.offerCount ?? "—"} · BSR ${o.bsr ?? "—"}${o.amazonRetailOffer ? " · ⚠ Amazon Retail" : ""}`);
    if (f) console.log(`  tarifas a ${f.price}: comisión ${f.referralFee.toFixed(2)} (${(f.referralRate * 100).toFixed(2)} %) · logística ${f.fulfillmentFee?.toFixed(2) ?? "—"} · total ${f.totalFees.toFixed(2)} ${f.currency}  [${f.sourceLabel}${f.estimated ? " · estimado" : ""}]`);
    for (const e of s.errors) console.log(`  ✗ ${e.step}: ${e.message}`);
  }
  const calls = replay.reduce((n, r) => n + r.log.length, 0);
  if (replay.length) console.log(`\n${calls} respuestas grabadas servidas a los clientes reales (SANDBOX).`);
}
