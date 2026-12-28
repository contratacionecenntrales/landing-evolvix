"use client";

import { startTransition, useActionState } from "react";
import { Check, Download, Eye, EyeOff, FileUp, FlaskConical, Layers, RefreshCw, RotateCcw, Save, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import {
  calibrateAction, confirmReadingAction, decideCalibrationAction, importLaunchesAction, loadSandboxLaunchesAction, readSalesAction, recordLaunchAction,
  revertPolicyAction, trackLaunchAction, untrackLaunchAction, type LearnState,
} from "./actions";

function Result({ state, testId }: { state: LearnState; testId?: string }) {
  if (!state) return null;
  return (
    <div className="flex flex-col gap-1 text-xs" data-testid={testId}>
      {state.error && <p role="alert" className="text-critical">{state.error}</p>}
      {state.message && <p role="status" className={state.ok ? "text-good-text" : "text-ink-2"}>{state.message}</p>}
      {state.errors?.length ? <ul className="list-disc pl-4 text-ink-2">{state.errors.map((e) => <li key={e}>{e}</li>)}</ul> : null}
    </div>
  );
}

/** Buttons without inputs: submitted without React's form reset (useActionState + startTransition). */
function ActionButton({ action, label, pending: pendingLabel, testId, variant, Icon }: {
  action: () => Promise<LearnState>; label: string; pending: string; testId: string; variant?: "outline"; Icon: typeof Check;
}) {
  const [state, run, pending] = useActionState<LearnState>(action, undefined);
  return (
    <form className="flex flex-col items-start gap-1" data-testid={testId} onSubmit={(e) => { e.preventDefault(); startTransition(() => run()); }}>
      <Button type="submit" size="sm" variant={variant} disabled={pending}><Icon aria-hidden className="size-3.5" />{pending ? pendingLabel : label}</Button>
      <Result state={state} testId={`${testId}-result`} />
    </form>
  );
}

export const CalibrateButton = () => <ActionButton action={calibrateAction} label="Calibrar ahora" pending="Calibrando…" testId="calibrate" Icon={FlaskConical} />;
export const RevertButton = () => <ActionButton action={revertPolicyAction} label="Volver a la política del código" pending="Volviendo…" testId="revert" variant="outline" Icon={RotateCcw} />;
export const SandboxLaunchesButton = () => <ActionButton action={loadSandboxLaunchesAction} label="Cargar lanzamientos de demostración" pending="Cargando…" testId="load-sandbox" variant="outline" Icon={Layers} />;

export function DecisionForm({ runId, version }: { runId: string; version: string }) {
  const [accepted, accept, pendingA] = useActionState<LearnState, FormData>(decideCalibrationAction.bind(null, runId, "ACCEPT"), undefined);
  const [rejected, reject, pendingR] = useActionState<LearnState, FormData>(decideCalibrationAction.bind(null, runId, "REJECT"), undefined);
  const pending = pendingA || pendingR;
  const submit = (which: "a" | "r") => (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget.form!);
    startTransition(() => (which === "a" ? accept(fd) : reject(fd)));
  };
  return (
    <form className="flex flex-col gap-2" data-testid="decision">
      <Label>Nota para el registro (opcional)<Textarea name="note" maxLength={500} placeholder="Por qué aceptas o rechazas" className="min-h-14" /></Label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending} onClick={submit("a")} data-testid="accept"><Check aria-hidden className="size-4" />Aceptar {version}</Button>
        <Button type="submit" variant="outline" disabled={pending} onClick={submit("r")} data-testid="reject"><X aria-hidden className="size-4" />Rechazar</Button>
      </div>
      <Result state={accepted ?? rejected} testId="decision-result" />
    </form>
  );
}

export function RecordLaunchForm({ products, marketplaces }: { products: Array<{ id: string; name: string }>; marketplaces: Array<{ id: string; label: string }> }) {
  const [state, action, pending] = useActionState<LearnState, FormData>(recordLaunchAction, undefined);
  return (
    <form className="flex flex-col gap-3" data-testid="record-launch" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Label className="sm:col-span-2">Producto del pipeline
          <Select name="product" required defaultValue="">
            <option value="" disabled>Elige el producto lanzado</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Label>
        <Label>Marketplace
          <Select name="marketplace" required defaultValue="AMAZON_US">{marketplaces.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</Select>
        </Label>
        <Label>Fecha de lanzamiento<Input name="launchedAt" type="date" required /></Label>
        <Label>Días de ventas observados<Input name="observedDays" inputMode="numeric" required placeholder="90" /></Label>
        <Label>Unidades vendidas en esos días<Input name="unitsSold" inputMode="decimal" required /></Label>
        <Label>Precio medio real<Input name="avgSellingPrice" inputMode="decimal" required placeholder="IVA incl. en UE/UK" /></Label>
        <Label>Margen neto antes de publicidad (%)<Input name="netMargin" inputMode="decimal" required placeholder="28,5" /></Label>
        <Label>TACoS: publicidad / ingresos sin IVA (%)<Input name="tacos" inputMode="decimal" required placeholder="12" /></Label>
        <Label>ROI real (%)<Input name="roi" inputMode="decimal" /></Label>
        <Label>ACOS real (%)<Input name="acos" inputMode="decimal" /></Label>
        <Label>Valoración media (1-5)<Input name="rating" inputMode="decimal" /></Label>
        <Label>Devoluciones (%)<Input name="returnRate" inputMode="decimal" /></Label>
        <Label>Coste aterrizado real por unidad<Input name="landedCostPerUnit" inputMode="decimal" /></Label>
        <label className="flex items-center gap-2 self-end text-xs"><input type="checkbox" name="discontinued" /> Discontinuado</label>
      </div>
      <div><Button type="submit" disabled={pending}><Save aria-hidden className="size-4" />{pending ? "Guardando…" : "Guardar resultado"}</Button></div>
      <Result state={state} testId="record-result" />
    </form>
  );
}

export function ImportLaunchesForm() {
  const [state, action, pending] = useActionState<LearnState, FormData>(importLaunchesAction, undefined);
  return (
    <form className="flex flex-col gap-2" data-testid="import-launches" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-ink-2">Archivo CSV (una fila por producto × marketplace)
          <input name="file" type="file" accept=".csv,text/csv" className="rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-ink file:mr-3 file:rounded file:border-0 file:bg-surface-2 file:px-2 file:py-1" />
        </label>
        <Button type="submit" disabled={pending}><FileUp aria-hidden className="size-4" />{pending ? "Importando…" : "Importar"}</Button>
        <a href="/aprendizaje/plantilla" className="inline-flex h-9 items-center gap-2 rounded-md border border-line px-3 text-sm hover:bg-surface-2"><Download aria-hidden className="size-4" /> Plantilla CSV</a>
      </div>
      <Result state={state} testId="import-result" />
    </form>
  );
}

export const ReadSalesButton = () => <ActionButton action={readSalesAction} label="Leer ventas ahora" pending="Leyendo ventas…" testId="read-sales" Icon={RefreshCw} />;
export const UntrackButton = ({ trackingId }: { trackingId: string }) => (
  <ActionButton action={untrackLaunchAction.bind(null, trackingId)} label="Dejar de seguir" pending="…" testId="untrack" variant="outline" Icon={EyeOff} />
);

export function TrackLaunchForm({ products, marketplaces }: { products: Array<{ id: string; name: string }>; marketplaces: Array<{ id: string; label: string }> }) {
  const [state, action, pending] = useActionState<LearnState, FormData>(trackLaunchAction, undefined);
  return (
    <form className="flex flex-col gap-3" data-testid="track-launch" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }}>
      <div className="grid gap-3 sm:grid-cols-4">
        <Label className="sm:col-span-2">Producto lanzado
          <Select name="product" required defaultValue="">
            <option value="" disabled>Elige el producto</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Label>
        <Label>Marketplace
          <Select name="marketplace" required defaultValue="AMAZON_US">{marketplaces.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</Select>
        </Label>
        <Label>Fecha de lanzamiento<Input name="launchedAt" type="date" required /></Label>
        <Label className="sm:col-span-2">ASIN propio o id de producto de TikTok<Input name="externalId" placeholder="Si lo dejas vacío, el del listing del producto" /></Label>
        <Label className="sm:col-span-2">Nota (opcional)<Input name="note" maxLength={200} /></Label>
      </div>
      <div><Button type="submit" disabled={pending}><Eye aria-hidden className="size-4" />{pending ? "Guardando…" : "Seguir sus ventas"}</Button></div>
      <Result state={state} testId="track-result" />
    </form>
  );
}

/** The CEO adds what the sales APIs do not give: the TACoS (required) and, optionally, the rest. */
const pctField = (x: number | null) => (x === null ? "" : String(Math.round(x * 1000) / 10).replace(".", ","));

export function ConfirmReadingForm({ readingId, defaultTacos, defaultAcos = null, fromAds = false }: { readingId: string; defaultTacos: number | null; defaultAcos?: number | null; fromAds?: boolean }) {
  const [state, action, pending] = useActionState<LearnState, FormData>(confirmReadingAction.bind(null, readingId), undefined);
  return (
    <form className="flex flex-col gap-2" data-testid="confirm-reading" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }}>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
        <Label>TACoS (%)<Input name="tacos" inputMode="decimal" required placeholder="12" defaultValue={pctField(defaultTacos)} /></Label>
        <Label>ACOS (%)<Input name="acos" inputMode="decimal" defaultValue={pctField(defaultAcos)} /></Label>
        <Label>Valoración<Input name="rating" inputMode="decimal" placeholder="4,5" /></Label>
        <Label>Devoluciones (%)<Input name="returnRate" inputMode="decimal" /></Label>
        <Label>Coste aterrizado real<Input name="landedCostPerUnit" inputMode="decimal" /></Label>
        <label className="col-span-full flex items-center gap-2 text-xs"><input type="checkbox" name="discontinued" /> Discontinuado</label>
      </div>
      {fromAds && <p className="text-xs text-ink-2" data-testid="tacos-from-ads">TACoS y ACOS precargados desde la API de publicidad (Amazon Ads: solo Sponsored Products; TikTok Ads: campañas con el id del producto en el nombre). Si inviertes en otros formatos o campañas, súbelos antes de confirmar.</p>}
      <div><Button type="submit" size="sm" disabled={pending}><Check aria-hidden className="size-3.5" />{pending ? "Registrando…" : fromAds ? "Confirmar resultado" : "Registrar resultado"}</Button></div>
      <Result state={state} testId="confirm-result" />
    </form>
  );
}
