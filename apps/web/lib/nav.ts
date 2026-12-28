import {
  Bell, Bot, Brain, Globe2, Cable, Compass, Factory, FileText, FlaskConical, FolderSearch, GraduationCap, Layers, LayoutDashboard, Network, Package,
  Megaphone, Palette, Radar, RefreshCw, Rocket, ScanSearch, ScrollText, Send, Settings2, Sparkles, Store, Trophy, UserSearch, Users, Vote, Workflow, Satellite,
 KeyRound } from "lucide-react";

export type NavIcon = typeof Bell;
export type NavBadgeKey = "alerts" | "learning" | "improvements" | "inbox";
export interface NavItem {
  href: string;
  label: string;
  /** What the room does, in a few words (command palette and tooltips). */
  hint: string;
  Icon: NavIcon;
  badge?: NavBadgeKey;
  ownerOnly?: boolean;
  children?: Array<{ href: string; label: string; Icon: NavIcon; hint: string }>;
}
export interface NavGroup { label: string; items: NavItem[] }

/** The whole map of the company: one source for the sidebar, the breadcrumb and the command palette. */
export const NAV: NavGroup[] = [
  {
    label: "Mando",
    items: [
      { href: "/cerebro", label: "El Cerebro", hint: "Resultados clave, cuello de botella y órdenes", Icon: Brain },
      { href: "/", label: "Centro de mando", hint: "Toda la empresa en directo", Icon: LayoutDashboard },
      { href: "/mision", label: "Control de misión", hint: "Cada agente, cada número y la telemetría en tiempo real", Icon: Satellite },
      { href: "/mercados", label: "Mercados", hint: "Un panel por país; cambia de mercado con un clic", Icon: Globe2 },
      { href: "/jarvis", label: "Jarvis", hint: "Chat, propuestas y Kanban de decisiones", Icon: Sparkles },
    ],
  },
  {
    label: "Proyecto",
    items: [
      {
        href: "/director", label: "Director", hint: "Plan de la primera inversión", Icon: Compass,
        children: [
          { href: "/director/tienda", label: "Tienda y sub-nichos", hint: "Reparto del stock por sub-nicho", Icon: Store },
          { href: "/director/informe", label: "Informe del nicho", hint: "Por qué este nicho, con fotos", Icon: FileText },
          { href: "/director/estudio", label: "Estudio creativo", hint: "Marketing y diseño del lanzamiento", Icon: Palette },
          { href: "/director/anuncios", label: "Cerebro de anuncios", hint: "50 ganchos × 3 cuerpos × 3 llamadas", Icon: Megaphone },
        ],
      },
      { href: "/ganadores", label: "Top 5 y marcas", hint: "Lo que supera todos los filtros hoy", Icon: Trophy },
      { href: "/responsables", label: "Responsables", hint: "Sí o no de cada jefe de departamento, cada hora", Icon: Vote },
      { href: "/proveedores", label: "Proveedores", hint: "Fábricas contactadas y cotizaciones", Icon: Send },
    ],
  },
  {
    label: "Inteligencia",
    items: [
      { href: "/escaner", label: "Escáner de catálogo", hint: "Amazon, Walmart, eBay, Etsy y más, producto a producto", Icon: ScanSearch },
      { href: "/vendedores", label: "Vendedores", hint: "Quién vende, quién es nuevo, en qué invierte y qué le funciona", Icon: UserSearch },
      { href: "/sala-de-juntas", label: "Sala de Juntas", hint: "Enjambre de scouts en directo", Icon: Network },
      { href: "/radar", label: "Radar viral", hint: "TikTok Shop y anuncios ganadores", Icon: Radar },
      { href: "/sourcing", label: "Sourcing", hint: "Cotizaciones y fábricas lado a lado", Icon: Factory },
      { href: "/laboratorio", label: "Laboratorio", hint: "Helium 10 y matriz de mercados", Icon: FlaskConical },
      { href: "/analisis-masivo", label: "Análisis masivo", hint: "Cientos de candidatos bajo estrés", Icon: Layers },
    ],
  },
  {
    label: "Operación",
    items: [
      { href: "/productos", label: "Productos", hint: "Imágenes y estudio en los 6 Amazon", Icon: Package },
      { href: "/nichos", label: "Nichos", hint: "Exports de Helium 10 y evaluaciones", Icon: FolderSearch },
      { href: "/agentes", label: "Agentes", hint: "Ejecuciones e informes de los 6 agentes", Icon: Bot },
      { href: "/alertas", label: "Alertas", hint: "Mercado, cartera y competidores", Icon: Bell, badge: "alerts" },
      { href: "/operaciones", label: "Operaciones", hint: "Conectores, colas y ejecuciones", Icon: Workflow },
    ],
  },
  {
    label: "Sistema",
    items: [
      { href: "/aprendizaje", label: "Aprendizaje", hint: "Resultados reales y calibración", Icon: GraduationCap, badge: "learning" },
      { href: "/mejora-continua", label: "Mejora continua", hint: "Lo que el sistema propone mejorar", Icon: RefreshCw, badge: "improvements" },
      { href: "/claves", label: "Claves y mantenimiento", hint: "Todas las claves de las APIs y los agentes que las mantienen", Icon: KeyRound, ownerOnly: true },
      { href: "/conexiones", label: "Conexiones", hint: "Fuentes externas y comprobaciones", Icon: Cable },
      { href: "/puesta-en-marcha", label: "Puesta en marcha", hint: "Servidor y ruta al primer nicho real", Icon: Rocket },
      { href: "/configuracion", label: "Configuración", hint: "Piloto automático y bandeja del CEO", Icon: Settings2, badge: "inbox" },
      { href: "/usuarios", label: "Usuarios", hint: "Personas, roles y permisos por área y mercado", Icon: Users, ownerOnly: true },
      { href: "/auditoria", label: "Auditoría", hint: "Quién hizo qué y cuándo", Icon: ScrollText, ownerOnly: true },
    ],
  },
];

export function isActive(href: string, path: string): boolean {
  return href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
}

/** Group › room › sub-room for a path (deepest match wins). */
export function trail(path: string): Array<{ label: string; href?: string }> {
  for (const g of NAV) {
    for (const it of g.items) {
      const child = it.children?.find((c) => isActive(c.href, path));
      if (child) return [{ label: g.label }, { label: it.label, href: it.href }, { label: child.label, href: child.href }];
      if (isActive(it.href, path)) return [{ label: g.label }, { label: it.label, href: it.href }];
    }
  }
  const extra: Record<string, string> = { evaluaciones: "Evaluación", acceso: "Acceso" };
  const seg = path.split("/")[1] ?? "";
  return extra[seg] ? [{ label: "Operación" }, { label: extra[seg]! }] : [];
}

/** Rooms outside the menu and the area they belong to (detail pages share their parent's area). */
const EXTRA_AREAS: Record<string, string> = { evaluaciones: "Operación" };

/** Permisos por área: the menu group a path belongs to, or null (sign-in, API, unknown paths). */
export function areaOf(path: string): string | null {
  let best: { area: string; len: number } | null = null;
  for (const g of NAV) {
    for (const it of g.items) {
      for (const href of [it.href, ...(it.children ?? []).map((c) => c.href)]) {
        if (isActive(href, path) && (!best || href.length > best.len)) best = { area: g.label, len: href.length };
      }
    }
  }
  if (best) return best.area;
  return EXTRA_AREAS[path.split("/")[1] ?? ""] ?? null;
}

/** May this user open this path? The owner and users without areas see every area of their role. */
export function areaAllowed(path: string, role: string, areas: readonly string[] | undefined): boolean {
  if (role === "OWNER" || !areas?.length) return true;
  const area = areaOf(path);
  return area === null || areas.includes(area);
}
