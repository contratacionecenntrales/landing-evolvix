import Link from "next/link";
import { Globe2 } from "lucide-react";
import { EXPAND_STATUS_LABEL, marketplaceLabel } from "@evolvix/ops";
import type { ExpansionProduct } from "@evolvix/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { expandMarketAction } from "./actions";

const pct = (x?: number) => (x === undefined ? "—" : `${(x * 100).toFixed(1).replace(".", ",")} %`);

/** Which products can be taken to this country with measured data, and why the others cannot. */
export function ExpansionCard({ country, products }: { country: string; products: ExpansionProduct[] }) {
  const ready = [...new Set(products.filter((p) => p.options.some((o) => o.status === "READY")).map((p) => p.name))];
  // one row per product name (test copies of the same product would repeat it)
  const names = new Set<string>();
  const shown = products.filter((p) => p.options.some((o) => o.status !== "ALREADY") && !names.has(p.name) && names.add(p.name)).slice(0, 12);
  if (!shown.length) return null;
  return (
    <Card data-testid="director-expansion">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Globe2 aria-hidden className="size-4" />Llevar productos a {country}</CardTitle>
        <CardDescription>
          Un producto se evalúa aquí solo con datos medidos: el precio de la Buy Box y las tarifas de SP-API de este Amazon (estudio de mercado) y el arancel de
          su aduana tomado de la evaluación. Si falta algo, no se estima: se dice qué falta. El piloto lo hace solo cada día antes del Top 5.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {ready.length ? (
          <form action={expandMarketAction}>
            <Button type="submit" data-testid="director-expand"><Globe2 aria-hidden className="size-4" />Evaluar {ready.length} producto(s) en {country}</Button>
          </form>
        ) : null}
        <Table>
          <thead><tr><Th>Producto</Th><Th>Marketplace</Th><Th>Estado</Th><Th className="text-right">Margen</Th><Th className="text-right">ROI</Th><Th>Motivo</Th></tr></thead>
          <tbody>
            {shown.flatMap((p) => p.options.filter((o) => o.status !== "ALREADY").map((o) => (
              <tr key={`${p.productId}-${o.marketplace}`}>
                <Td><Link className="underline" href={`/productos/${p.productId}`}>{p.name}</Link></Td>
                <Td>{marketplaceLabel(o.marketplace)}</Td>
                <Td><Badge className={o.status === "READY" ? "border-good text-good-text" : "text-ink-2"}>{EXPAND_STATUS_LABEL[o.status]}</Badge></Td>
                <Td className="text-right tabular-nums whitespace-nowrap">{pct(o.netMargin)}</Td>
                <Td className="text-right tabular-nums whitespace-nowrap">{pct(o.roi)}</Td>
                <Td className="text-xs text-ink-2">{o.reason}</Td>
              </tr>
            )))}
          </tbody>
        </Table>
      </CardContent>
    </Card>
  );
}
