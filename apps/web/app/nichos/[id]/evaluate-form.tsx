"use client";

import { startTransition, useActionState, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { evaluateAction, type FormState } from "../actions";

export type FormDefaults = Record<string, string>;

export interface ExtraMarket { id: string; label: string; currency: string; region: string; needsFulfillment: boolean; tiktok: boolean; vatIncluded: boolean }
export interface ExtraMarketGroup { region: string; markets: ExtraMarket[] }

interface Props {
  projectId: string;
  marketplaceLabel: string;
  currency: string;
  needsFulfillmentFee: boolean;
  attributes: Array<[string, string]>;
  defaults: FormDefaults;
  hints: { medianPrice: string | null };
  blocked: string | null;
  extraMarkets: ExtraMarketGroup[];
}

export function EvaluateForm({ projectId, marketplaceLabel, currency, needsFulfillmentFee, attributes, defaults, hints, blocked, extraMarkets }: Props) {
  const [state, action, pending] = useActionState<FormState, FormData>(evaluateAction.bind(null, projectId), undefined);
  const err = state?.errors ?? {};
  // React resets uncontrolled forms after an action: re-seed with what the user sent.
  const vals: FormDefaults = { ...defaults, ...(state?.values ?? {}) };

  return (
    <form
      className="flex flex-col gap-6"
      // Submit manually so React does not reset the form after the action (it would drop
      // <select> choices and everything typed when validation fails).
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      {blocked ? <p role="alert" className="text-sm text-critical">{blocked}</p> : null}

      <Section title="Producto">
        <Field vals={vals} err={err} name="name" label="Nombre" type="text" />
        <Field vals={vals} err={err} name="category" label="Categoría" type="text" />
        <Field vals={vals} err={err} name="lengthCm" label="Largo (cm, embalado)" />
        <Field vals={vals} err={err} name="widthCm" label="Ancho (cm)" />
        <Field vals={vals} err={err} name="heightCm" label="Alto (cm)" />
        <Field vals={vals} err={err} name="weightKg" label="Peso (kg)" />
        <fieldset className="col-span-full">
          <legend className="mb-2 text-xs font-medium text-ink-2">Atributos (logística y compliance)</legend>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {attributes.map(([k, label]) => (
              <label key={k} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name={`attr_${k}`} defaultChecked={vals[`attr_${k}`] === "on"} /> {label}
              </label>
            ))}
          </div>
        </fieldset>
      </Section>

      <Section title="Sourcing y flete (USD)" note="Agente Sourcing — coste por unidad y logística internacional.">
        <Field vals={vals} err={err} name="unitCost" label="Coste unitario (USD)" />
        <Label>Incoterm
          <Select name="incoterm" defaultValue={vals.incoterm ?? "FOB"}>
            <option value="FOB">FOB</option><option value="EXW">EXW</option><option value="DDP">DDP</option>
          </Select>
        </Label>
        <Field vals={vals} err={err} name="originCountry" label="País de origen (ISO)" type="text" />
        <Field vals={vals} err={err} name="moq" label="MOQ (uds)" step="1" />
        <Field vals={vals} err={err} name="unitsPerShipment" label="Unidades por envío" step="1" />
        <Field vals={vals} err={err} name="manufacturingDays" label="Días de fabricación" />
        <Label>Modo de flete
          <Select name="freightMode" defaultValue={vals.freightMode ?? "SEA_LCL"}>
            <option value="SEA_LCL">Marítimo LCL</option><option value="SEA_FCL">Marítimo FCL</option>
            <option value="AIR">Aéreo</option><option value="EXPRESS">Exprés</option>
          </Select>
        </Label>
        <Field vals={vals} err={err} name="freightRate" label="Tarifa (USD/CBM marítimo · USD/kg aéreo)" required={false} hint="No aplica en DDP." />
        <Field vals={vals} err={err} name="transitDays" label="Días de tránsito hasta almacén" />
        <Field vals={vals} err={err} name="fixedCostPerShipment" label="Costes fijos por envío (USD)" required={false} hint="Aduanas, ISF, handling." />
        <Field vals={vals} err={err} name="insuranceRate" label="Seguro (%)" required={false} />
        <Field vals={vals} err={err} name="prepCostPerUnit" label="Preparación por unidad (USD)" required={false} />
      </Section>

      <Section title={`Precio y tarifas en ${marketplaceLabel} (${currency})`} note="Agente CFO — si no indicas una tarifa, se usa la de referencia y queda marcada como supuesto.">
        <Field vals={vals} err={err} name="sellingPrice" label={`Precio de venta (${currency})`} hint={hints.medianPrice ? `Mediana Xray: ${hints.medianPrice}` : undefined} />
        <Field vals={vals} err={err} name="dutyRate" label="Arancel (%)" />
        <Field vals={vals} err={err} name="additionalTariffRate" label="Arancel adicional (%)" required={false} hint="Sección 301 / recíproco / antidumping." />
        <Field vals={vals} err={err} name="returnRate" label="Tasa de devolución (%)" />
        <Field vals={vals} err={err} name="unsellableReturnShare" label="Devoluciones no revendibles (%)" />
        <Field vals={vals} err={err} name="avgMonthsInStorage" label="Meses medios en almacén" />
        <Field vals={vals} err={err} name="referralRate" label="Comisión de referencia (%)" required={false} hint="Vacío = valor de referencia." />
        <Field vals={vals} err={err} name="fulfillmentFee" label={`Tarifa de fulfilment (${currency})`} required={needsFulfillmentFee}
          hint={needsFulfillmentFee ? "Obligatoria fuera de Amazon US." : "Vacío = estimación FBA de referencia."} />
        <Field vals={vals} err={err} name="inboundFeePerUnit" label={`Inbound / placement (${currency})`} required={false} />
        <Field vals={vals} err={err} name="storageCostPerUnitMonth" label={`Almacenaje por unidad y mes (${currency})`} required={false} />
      </Section>

      <ExtraMarkets groups={extraMarkets} vals={vals} err={err} mainLabel={marketplaceLabel} />

      <Section title="Señales que Helium 10 no exporta" note="Agente Hunter — histórico de BSR y ventas (Keepa / Product Tracker), conversión PPC.">
        <Field vals={vals} err={err} name="bsr90dAvg" label="BSR medio 90 días" />
        <Field vals={vals} err={err} name="bsr365dAvg" label="BSR medio 365 días" />
        <Field vals={vals} err={err} name="ppcConversionRate" label="Conversión PPC esperada (%)" />
        <Field vals={vals} err={err} name="tiktokTrendGrowth30d" label="Tendencia TikTok 30 d (%)" required={false} />
        <Label className="col-span-full">Ventas del nicho últimos 12 meses (uds, de la más antigua a la más reciente)
          <Input name="monthlySales12m" type="text" defaultValue={vals.monthlySales12m ?? ""} required placeholder="9800, 9400, …"
            className={err.monthlySales12m ? "border-critical" : ""} />
          {err.monthlySales12m ? <span className="text-critical">{err.monthlySales12m}</span> : null}
        </Label>
      </Section>

      <Section title="TikTok, reseñas y legal" note="Agentes Listing y Compliance. Los campos sociales y de reseñas son opcionales, pero sin ellos el veredicto no puede ser PASS.">
        <Field vals={vals} err={err} name="avgEngagementRate" label="Engagement medio vídeos (%)" required={false} />
        <Label>Demostrable en 3 s (1–5)
          <Select name="demoability3s" defaultValue={vals.demoability3s ?? ""}>
            <option value="">—</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        </Label>
        <Label>Riesgo de patentes
          <Select name="patentRisk" defaultValue={vals.patentRisk ?? "NONE"}>
            <option value="NONE">Ninguno</option><option value="LOW">Bajo</option><option value="MEDIUM">Medio</option><option value="HIGH">Alto</option>
          </Select>
        </Label>
        <div className="flex flex-col justify-end gap-2 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" name="trademarkConflict" defaultChecked={vals.trademarkConflict === "on"} /> Conflicto de marca</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="gatedCategory" defaultChecked={vals.gatedCategory === "on"} /> Categoría restringida</label>
        </div>
        <Label className="col-span-full">Defectos de la competencia (reseñas 1–3★), uno por línea: tema; % reseñas negativas; solucionable si/no; coste del arreglo USD
          <Textarea name="defects" defaultValue={vals.defects ?? ""} placeholder="Tapas que gotean; 32; si; 0.15" className={err.defects ? "border-critical" : ""} />
          {err.defects ? <span className="text-critical">{err.defects}</span> : null}
        </Label>
      </Section>

      <Section title="Tipos de cambio (unidades por 1 USD)">
        <Field vals={vals} err={err} name="fxEUR" label="EUR" />
        <Field vals={vals} err={err} name="fxGBP" label="GBP" />
        <Field vals={vals} err={err} name="fxCNY" label="CNY" />
      </Section>

      {state?.message ? <p role="alert" className="text-sm text-critical">{state.message}</p> : null}
      {Object.keys(err).filter((k) => k.includes(".") || k === "xray" || k === "form" || k.startsWith("m_")).map((k) => (
        <p key={k} className="text-sm text-critical">{k}: {err[k]}</p>
      ))}
      <div><Button type="submit" disabled={pending || Boolean(blocked)}>{pending ? "Evaluando…" : "Evaluar con el Gatekeeper"}</Button></div>
    </form>
  );
}

/**
 * F13 · Otros mercados: each one switched on adds its own block. Customs may be left empty (same customs in the whole
 * region); price, returns, storage and fulfilment are per channel.
 */
function ExtraMarkets({ groups, vals, err, mainLabel }: { groups: ExtraMarketGroup[]; vals: FormDefaults; err: Record<string, string>; mainLabel: string }) {
  const all = groups.flatMap((g) => g.markets);
  const [on, setOn] = useState<Set<string>>(() => new Set(all.filter((m) => vals[`m_${m.id}_on`] === "on").map((m) => m.id)));
  const toggle = (id: string) => setOn((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const k = (id: string, f: string) => `m_${id}_${f}`;
  return (
    <fieldset className="rounded-lg border border-line p-4" data-testid="extra-markets">
      <legend className="px-1 text-sm font-semibold">Otros mercados</legend>
      <p className="mb-3 text-xs text-ink-2">
        Además de {mainLabel}, marca dónde más venderías: el Gatekeeper calcula la economía de cada uno y la métrica 11 (escalabilidad)
        deja de marcar «un solo mercado». El arancel puede quedar vacío: se toma del otro mercado de la misma aduana (EE. UU., UE o Reino Unido), nunca de otra.
      </p>
      <div className="flex flex-col gap-3">
        {groups.map((g) => (
          <div key={g.region} className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="w-32 text-xs font-medium text-ink-2">{g.region}</span>
            {g.markets.map((m) => (
              <label key={m.id} className="flex items-center gap-1.5">
                <input type="checkbox" name={k(m.id, "on")} checked={on.has(m.id)} onChange={() => toggle(m.id)} data-testid="extra-market-toggle" data-market={m.id} /> {m.label}
              </label>
            ))}
          </div>
        ))}
      </div>
      {all.filter((m) => on.has(m.id)).map((m) => (
        <div key={m.id} className="mt-4 rounded-md border border-line p-3" data-testid="extra-market" data-market={m.id}>
          <div className="mb-2 text-sm font-medium">{m.label} <span className="font-normal text-ink-2">({m.currency})</span></div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Field vals={vals} err={err} name={k(m.id, "sellingPrice")} label={`Precio de venta (${m.currency}${m.vatIncluded ? ", con IVA" : ""})`} />
            <Field vals={vals} err={err} name={k(m.id, "dutyRate")} label="Arancel (%)" required={false} hint="Vacío = el de la misma aduana." />
            <Field vals={vals} err={err} name={k(m.id, "additionalTariffRate")} label="Arancel adicional (%)" required={false} hint="Vacío = el de la misma aduana." />
            <Field vals={vals} err={err} name={k(m.id, "returnRate")} label="Tasa de devolución (%)" />
            <Field vals={vals} err={err} name={k(m.id, "unsellableReturnShare")} label="Devoluciones no revendibles (%)" />
            <Field vals={vals} err={err} name={k(m.id, "avgMonthsInStorage")} label="Meses medios en almacén" />
            <Field vals={vals} err={err} name={k(m.id, "referralRate")} label="Comisión de referencia (%)" required={false} hint="Vacío = valor de referencia." />
            <Field vals={vals} err={err} name={k(m.id, "fulfillmentFee")} label={`Tarifa de fulfilment (${m.currency})`} required={m.needsFulfillment}
              hint={m.needsFulfillment ? "Obligatoria fuera de Amazon US." : "Vacío = estimación FBA de referencia."} />
            <Field vals={vals} err={err} name={k(m.id, "inboundFeePerUnit")} label={`Inbound / placement (${m.currency})`} required={false} />
            <Field vals={vals} err={err} name={k(m.id, "storageCostPerUnitMonth")} label={`Almacenaje por unidad y mes (${m.currency})`} required={false} />
            {m.tiktok ? (
              <>
                <Field vals={vals} err={err} name={k(m.id, "affiliateCommissionRate")} label="Comisión de afiliados (%)" required={false} hint="Con la cuota de pedidos por afiliados." />
                <Field vals={vals} err={err} name={k(m.id, "affiliateOrderShare")} label="Pedidos por afiliados (%)" required={false} />
              </>
            ) : null}
          </div>
        </div>
      ))}
    </fieldset>
  );
}

interface FieldProps {
  name: string; label: string; type?: string; step?: string; required?: boolean; hint?: string; placeholder?: string;
  vals: FormDefaults; err: Record<string, string>;
}

function Field({ name, label, type = "number", step = "any", required = true, hint, placeholder, vals, err }: FieldProps) {
  return (
    <Label>
      {label}
      <Input name={name} type={type} step={step} required={required} defaultValue={vals[name] ?? ""} placeholder={placeholder}
        aria-invalid={Boolean(err[name])} className={err[name] ? "border-critical" : ""} />
      {err[name] ? <span className="text-critical">{err[name]}</span> : hint ? <span className="font-normal">{hint}</span> : null}
    </Label>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-lg border border-line p-4">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {note ? <p className="mb-3 text-xs text-ink-2">{note}</p> : null}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">{children}</div>
    </fieldset>
  );
}
