import Link from "next/link";
import { createAccessRuntime, MIN_USER_PASSWORD, normalizeAreas, ROLES, USER_AREAS } from "@evolvix/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { ROLE_NAME } from "@/lib/roles";
import { sessionUser } from "@/lib/guard";
import { accessConfig } from "@/lib/session";
import { ASSIGNABLE_MARKETS, marketSpace, normalizeMarkets } from "@evolvix/ops";
import { MarketBadge } from "@/components/shell/market-switcher";
import { createUserAction, updateUserAction } from "./actions";

/** Country checkboxes: none ticked = the user sees every market. The owner always sees every market. */
function MarketChecks({ value = [] }: { value?: readonly string[] }) {
  return (
    <fieldset className="flex flex-wrap items-center gap-1.5" data-testid="user-markets">
      <legend className="sr-only">Mercados</legend>
      {ASSIGNABLE_MARKETS.map((k) => marketSpace(k)!).map((m) => (
        <label key={m.key} className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line px-1.5 py-1 text-[12px] has-[:checked]:border-accent has-[:checked]:bg-surface-2">
          <input type="checkbox" name="markets" value={m.key} defaultChecked={value.includes(m.key)} className="size-3.5 accent-[var(--accent)]" />
          <MarketBadge m={m} size={14} />{m.code}
        </label>
      ))}
    </fieldset>
  );
}

/** Area checkboxes (menu groups): none ticked = every area of the role. The owner always opens everything. */
function AreaChecks({ value = [] }: { value?: readonly string[] }) {
  return (
    <fieldset className="flex flex-wrap items-center gap-1.5" data-testid="user-areas">
      <legend className="sr-only">Áreas</legend>
      {USER_AREAS.map((a) => (
        <label key={a} className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line px-1.5 py-1 text-[12px] has-[:checked]:border-accent has-[:checked]:bg-surface-2">
          <input type="checkbox" name="areas" value={a} defaultChecked={value.includes(a)} className="size-3.5 accent-[var(--accent)]" />{a}
        </label>
      ))}
    </fieldset>
  );
}

export const dynamic = "force-dynamic";

const ROLE_HINT = {
  OWNER: "Todo, también usuarios, registro de auditoría, política, piloto automático y delegación.",
  OPERATOR: "Trabaja el día a día: nichos, evaluaciones, agentes, enjambre, análisis, alertas, ventas. No toca usuarios, política ni delegación.",
  VIEWER: "Solo mira: ninguna acción que cambie datos.",
} as const;
const when = (d: Date | null | undefined) => (d ? d.toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" }) : "—");

export default async function UsuariosPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const me = await sessionUser();
  const users = await createAccessRuntime().list();
  const enabled = accessConfig(process.env).enabled;
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold">Usuarios y permisos</h1>
        <p className="max-w-3xl text-sm text-ink-2">
          Cada persona entra con su correo y su contraseña, y cada acción queda en el <Link className="underline" href="/auditoria">registro de auditoría</Link> con
          su nombre. La contraseña compartida del equipo sigue funcionando como propietario (deja el correo vacío al entrar). Las contraseñas se guardan
          con scrypt; nunca se muestran ni se pueden recuperar, solo cambiar.
        </p>
        {!enabled && (
          <p className="mt-2 max-w-3xl text-sm text-warning" data-testid="access-open">
            El acceso está abierto (sin contraseña configurada en el servidor): los usuarios solo cuentan cuando se configuran
            EVOLVIX_ACCESS_PASSWORD y EVOLVIX_SESSION_SECRET.
          </p>
        )}
      </div>
      {sp.error && <p className="rounded-md border border-critical p-3 text-sm text-critical" data-testid="users-error">{sp.error}</p>}
      {sp.ok && <p className="rounded-md border border-line p-3 text-sm" data-testid="users-ok">{sp.ok}</p>}

      <div className="grid gap-3 md:grid-cols-3">
        {ROLES.map((r) => (
          <Card key={r}><CardHeader><CardTitle>{ROLE_NAME[r]}</CardTitle><CardDescription>{ROLE_HINT[r]}</CardDescription></CardHeader></Card>
        ))}
      </div>

      <Card>
        <CardHeader><CardTitle>Nuevo usuario</CardTitle><CardDescription>Dale la contraseña en persona o por un canal seguro; puede cambiarla un propietario.</CardDescription></CardHeader>
        <CardContent>
          <form action={createUserAction} className="grid gap-3 md:grid-cols-5" data-testid="user-create">
            <Label>Nombre<Input name="name" required maxLength={80} /></Label>
            <Label>Correo<Input name="email" type="email" required autoComplete="off" /></Label>
            <Label>Rol<Select name="role" defaultValue="OPERATOR">{ROLES.map((r) => <option key={r} value={r}>{ROLE_NAME[r]}</option>)}</Select></Label>
            <Label>Contraseña (≥ {MIN_USER_PASSWORD})<Input name="password" type="password" required minLength={MIN_USER_PASSWORD} autoComplete="new-password" /></Label>
            <div className="flex items-end"><Button type="submit">Crear usuario</Button></div>
            <div className="flex flex-col gap-1 md:col-span-5"><span className="text-[12.5px] text-ink-2">Mercados que ve (ninguno marcado = todos; el propietario siempre los ve todos)</span><MarketChecks /></div>
            <div className="flex flex-col gap-1 md:col-span-5"><span className="text-[12.5px] text-ink-2">Áreas del menú que puede abrir (ninguna marcada = todas las de su rol; el propietario las abre todas)</span><AreaChecks /></div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Usuarios ({users.length})</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-3">
          {users.length === 0 && <p className="text-sm text-ink-2">Aún no hay usuarios con nombre: todo el equipo entra con la contraseña compartida.</p>}
          {users.map((u) => (
            <div key={u.id} className="flex flex-wrap items-center gap-3 border-b border-line pb-3" data-testid="user-row" data-email={u.email} data-role={u.role} data-active={u.active ? "1" : "0"}>
              <div className="min-w-56">
                <div className="font-medium">{u.name} {u.id === me?.id && <span className="text-xs text-ink-2">(tú)</span>}</div>
                <div className="text-xs text-ink-2">{u.email} · último acceso {when(u.lastLoginAt)} · creado por {u.createdBy ?? "—"}</div>
              </div>
              <Badge>{ROLE_NAME[u.role]}</Badge>
              <Badge data-testid="user-market-badge">{u.role === "OWNER" || !u.markets.length ? "Todos los mercados" : normalizeMarkets(u.markets).join(" · ")}</Badge>
              <Badge data-testid="user-area-badge">{u.role === "OWNER" || !u.areas.length ? "Todas las áreas" : normalizeAreas(u.areas).join(" · ")}</Badge>
              {!u.active && <Badge className="border-critical text-critical">Desactivado</Badge>}
              <form action={updateUserAction.bind(null, "ROLE")} className="flex items-center gap-2">
                <input type="hidden" name="userId" value={u.id} />
                <Select name="role" defaultValue={u.role} className="w-36" aria-label="Rol">{ROLES.map((r) => <option key={r} value={r}>{ROLE_NAME[r]}</option>)}</Select>
                <Button type="submit" variant="outline">Cambiar rol</Button>
              </form>
              <form action={updateUserAction.bind(null, u.active ? "DEACTIVATE" : "ACTIVATE")}>
                <input type="hidden" name="userId" value={u.id} />
                <Button type="submit" variant="outline" data-testid="user-toggle">{u.active ? "Desactivar" : "Activar"}</Button>
              </form>
              <form action={updateUserAction.bind(null, "MARKETS")} className="flex flex-wrap items-center gap-2" data-testid="user-markets-form">
                <input type="hidden" name="userId" value={u.id} />
                <MarketChecks value={normalizeMarkets(u.markets)} />
                <Button type="submit" variant="outline">Guardar mercados</Button>
              </form>
              <form action={updateUserAction.bind(null, "AREAS")} className="flex flex-wrap items-center gap-2" data-testid="user-areas-form">
                <input type="hidden" name="userId" value={u.id} />
                <AreaChecks value={normalizeAreas(u.areas)} />
                <Button type="submit" variant="outline">Guardar áreas</Button>
              </form>
              <form action={updateUserAction.bind(null, "PASSWORD")} className="flex items-center gap-2">
                <input type="hidden" name="userId" value={u.id} />
                <Input name="password" type="password" minLength={MIN_USER_PASSWORD} required placeholder="Nueva contraseña" className="w-44" autoComplete="new-password" />
                <Button type="submit" variant="outline">Cambiar contraseña</Button>
              </form>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
