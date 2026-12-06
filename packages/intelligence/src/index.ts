export * from "./types.js";
export { INTEL_POLICY, type IntelPolicy, type IntelMarket, type HookType, type AdAngle, type FunnelType } from "./policy.js";
export { ORG, MISSION_SCOUTS, agentNode, subordinates, type AgentNode, type AgentRole, type MissionScout } from "./hierarchy.js";
export { planMission } from "./plan.js";
export { normalizeText, tokens, idf, similarity, classifyHook, classifyAngles, detectOffers, classifyFunnel, domainOf, complianceAttributes, slug } from "./analysis/text.js";
export { growth7d, scoreTikTok, hookBreakdown, daysActive, scoreAd, unitCostUsd, scoreFactory } from "./analysis/scoring.js";
export { buildSources, SourceNotConfiguredError, type IntelSources, type SourceConfig } from "./connectors/sources.js";
export { createIntelligenceConnectors, INTEL_RECORDINGS, type IntelConnectors, type IntelConnectorOptions } from "./connectors/factory.js";
export { SkipScout, finalizeReport, type ScoutContext, type Scout, type Helium10Data } from "./scouts/common.js";
export { tiktokScout } from "./scouts/tiktok.js";
export { metaScout, type AdInsight } from "./scouts/meta.js";
export { factoryScout } from "./scouts/factory.js";
export { arbitrageScout, type ArbitrageGap } from "./scouts/arbitrage.js";
export { hunterScout, type Helium10Item } from "./scouts/hunter.js";
export { consolidateMarketIntelligence, screeningMargin, MANAGER_KEY, type ScoutOutcome, type ManagerStep } from "./managers/market-intelligence.js";
export { jarvisReview } from "./jarvis-review.js";
export { SwarmEngine, SCOUTS, type SwarmEngineDeps, type MissionResult } from "./engine.js";
export type { SwarmStore, MissionRecord, TaskRecord, NewTask } from "./store.js";
export { MemorySwarmStore } from "./memory-store.js";
export { evaluationDefaults } from "./candidate.js";
export {
  consolidateProductSupply, SUPPLY_MANAGER_KEY, SUPPLY_ANALYSTS,
  type SupplyAnalyst, type SupplyAnalystReport, type SupplyBrief, type SupplyConflict, type SupplyConflictType, type SupplyGatekeeperView,
} from "./managers/product-supply.js";
