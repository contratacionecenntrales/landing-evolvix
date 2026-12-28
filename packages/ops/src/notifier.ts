import type { Transport } from "@evolvix/marketplaces";
import { fetchTransport } from "@evolvix/marketplaces";
import type { AlertSeverity } from "./alerts.js";

export interface Notification {
  severity: AlertSeverity;
  title: string;
  body: string;
  /** Deep link in the Command Center (relative). */
  path?: string;
}

export interface NotifyResult { channel: string; delivered: boolean; detail: string }

/** Outbound channel for alerts and the daily briefing. Every alert is stored in-app regardless. */
export interface Notifier {
  readonly channel: string;
  notify(items: Notification[]): Promise<NotifyResult>;
}

const ICON: Record<AlertSeverity, string> = { CRITICAL: "🔴", WARNING: "🟠", INFO: "🔵" };

/** Slack-compatible incoming webhook ({ text }). */
export class WebhookNotifier implements Notifier {
  readonly channel = "webhook";

  constructor(private readonly url: string, private readonly transport: Transport = fetchTransport(10_000), private readonly baseUrl = "") {}

  async notify(items: Notification[]): Promise<NotifyResult> {
    if (!items.length) return { channel: this.channel, delivered: false, detail: "nada que enviar" };
    const text = items.map((i) => `${ICON[i.severity]} *${i.title}*\n${i.body}${i.path ? `\n${this.baseUrl}${i.path}` : ""}`).join("\n\n");
    const res = await this.transport({ method: "POST", url: this.url, headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
    return { channel: this.channel, delivered: res.status < 300, detail: `HTTP ${res.status}` };
  }
}

/** SANDBOX / no webhook configured: nothing leaves the system. */
export class InAppOnlyNotifier implements Notifier {
  readonly channel = "in-app";
  constructor(private readonly reason: string) {}
  async notify(items: Notification[]): Promise<NotifyResult> {
    return { channel: this.channel, delivered: false, detail: `${items.length} aviso(s) solo en el Command Center (${this.reason})` };
  }
}

export function createNotifier(env: Record<string, string | undefined>, transport?: Transport): Notifier {
  // resolved at each use: a webhook set in the Panel de claves reaches long-lived processes (the worker) without a restart
  const current = (): Notifier => {
    const url = env.EVOLVIX_ALERT_WEBHOOK_URL;
    if (env.EVOLVIX_MODE !== "LIVE") return new InAppOnlyNotifier("modo SANDBOX");
    if (!url) return new InAppOnlyNotifier("sin EVOLVIX_ALERT_WEBHOOK_URL");
    return new WebhookNotifier(url, transport, env.EVOLVIX_PUBLIC_URL || env.RENDER_EXTERNAL_URL || "");
  };
  return { get channel() { return current().channel; }, notify: (items) => current().notify(items) };
}
