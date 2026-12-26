import { z } from "zod";
import { agentContextSchema, type AgentContext } from "./context.js";

/**
 * Structured inter-agent protocol. Every agent ends its run with one `AgentReport`
 * (validated against this schema — the same JSON Schema is given to the model as the
 * `submit_report` tool), and every finding must cite the tool calls that produced its numbers.
 */
export const DEPARTMENT_AGENTS = ["HUNTER", "SOURCING", "COMPLIANCE", "LISTING", "MEDIA_BUYER", "CFO"] as const;
export type DepartmentAgent = (typeof DEPARTMENT_AGENTS)[number];
export const departmentAgentSchema = z.enum(DEPARTMENT_AGENTS);

export const severitySchema = z.enum(["INFO", "WARN", "CRITICAL"]);

export const findingSchema = z.object({
  title: z.string().min(3).max(160),
  detail: z.string().min(3).max(1200),
  severity: severitySchema,
  /** tool_use ids (from this run) whose outputs support the finding. */
  evidence: z.array(z.string()).min(1),
});

export const actionSchema = z.object({
  owner: z.enum([...DEPARTMENT_AGENTS, "CEO"]),
  action: z.string().min(3).max(400),
  priority: z.enum(["P1", "P2", "P3"]),
});

export const artifactSchema = z.object({
  kind: z.enum(["LISTING_DRAFT", "TIKTOK_SCRIPT", "PPC_PLAN", "RFQ", "CASHFLOW", "COMPLIANCE_PLAN", "NOTE"]),
  title: z.string().min(3).max(160),
  body: z.string().min(1).max(8000),
});

export const agentReportSchema = z.object({
  summary: z.string().min(10).max(1500),
  recommendation: z.enum(["GO", "NO_GO", "REVIEW", "INFO"]),
  confidence: z.number().min(0).max(1),
  findings: z.array(findingSchema).min(1).max(12),
  actions: z.array(actionSchema).max(12),
  /** Key figures (copied from tool outputs), e.g. { netMargin: 0.34 }. */
  metrics: z.record(z.string(), z.number()),
  artifacts: z.array(artifactSchema).max(6),
});
export type AgentReport = z.infer<typeof agentReportSchema>;
export type Finding = z.infer<typeof findingSchema>;

export const consultSchema = z.object({
  agent: departmentAgentSchema,
  question: z.string().min(10).max(1000),
});

export const agentTaskSchema = z.object({
  agent: departmentAgentSchema,
  objective: z.string().min(5).max(2000),
  context: agentContextSchema,
});
export interface AgentTask {
  agent: DepartmentAgent;
  objective: string;
  context: AgentContext;
}

/** JSON Schema for a zod schema, as accepted by the Messages API `input_schema`. */
export function toInputSchema(schema: z.ZodType): { type: "object"; [k: string]: unknown } {
  const { $schema: _drop, ...json } = z.toJSONSchema(schema, { io: "input" }) as Record<string, unknown>;
  if (json.type !== "object") throw new Error("tool input schema must be an object");
  return json as { type: "object"; [k: string]: unknown };
}
