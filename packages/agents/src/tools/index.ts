import type { ToolDefinition } from "./types.js";
import { affiliatesTool, cashFlowTool, fxStressTool, priceSensitivityTool, supplierQuotesTool, unitEconomicsTool } from "./finance.js";
import { complianceTool, gatekeeperTool, keywordsTool, listingLintTool, ppcTool, reviewsTool } from "./market.js";

export * from "./types.js";
export * from "./finance.js";
export * from "./market.js";

/** Every agent tool by name. Tools are pure functions of (input, context, policies). */
export const TOOLS: Record<string, ToolDefinition> = Object.fromEntries(
  [
    gatekeeperTool, unitEconomicsTool, priceSensitivityTool, fxStressTool, cashFlowTool, supplierQuotesTool,
    affiliatesTool, reviewsTool, keywordsTool, listingLintTool, complianceTool, ppcTool,
  ].map((t) => [t.name, t as unknown as ToolDefinition]),
);
