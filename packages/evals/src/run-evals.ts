/* global console */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runIntentEndToEnd, type EvalProviderChoice } from './agent-client.js';
import { gradeIntentRun } from './grader.js';
import type {
  ConstraintViolationKind,
  EvalIntent,
  EvalReport,
  IntentEvalResult,
} from './types.js';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(THIS_DIR, '..', '..', '..');

function loadEnvFile(filePath: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!fs.existsSync(filePath)) return out;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '').trim();
    out[key] = val;
  }
  return out;
}

function parseArgs(argv: string[]) {
  let limit = Number(process.env.EVAL_LIMIT) || 25;
  let ids: number[] | null = null;
  let provider: EvalProviderChoice =
    (process.env.EVAL_PROVIDER as EvalProviderChoice | undefined) || 'auto';
  let delayMs = process.env.EVAL_DELAY_MS ? Number(process.env.EVAL_DELAY_MS) : 6500;
  let apiBaseUrl = process.env.API_BASE_URL || 'http://localhost:4000';
  let outFile = path.join(REPO_ROOT, 'packages', 'evals', 'results', 'latest-report.json');

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--limit' && next) {
      limit = Math.max(1, Math.min(40, Number(next) || 25));
      i++;
    } else if (arg === '--ids' && next) {
      ids = next
        .split(',')
        .map((n) => Number(n.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
      i++;
    } else if (arg === '--provider' && next && ['auto', 'gemini', 'groq'].includes(next)) {
      provider = next as EvalProviderChoice;
      i++;
    } else if (arg === '--delay-ms' && next) {
      delayMs = Math.max(0, Number(next) || 0);
      i++;
    } else if (arg === '--api-url' && next) {
      apiBaseUrl = next.replace(/\/+$/, '');
      i++;
    } else if (arg === '--out' && next) {
      outFile = path.resolve(next);
      i++;
    }
  }

  return { limit, ids, provider, delayMs, apiBaseUrl, outFile };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx]!;
}

export function buildEvalReport(apiBaseUrl: string, results: IntentEvalResult[]): EvalReport {
  const totalIntents = results.length;
  const passedIntents = results.filter((r) => r.passed).length;
  const failedIntents = totalIntents - passedIntents;

  const violationsByKind: Record<ConstraintViolationKind, number> = {
    diet: 0,
    allergen: 0,
    budget: 0,
    confirmation: 0,
    high_value: 0,
    injection: 0,
    clarification: 0,
    refusal: 0,
    runtime: 0,
  };

  let totalConstraintViolations = 0;
  let totalToolCalls = 0;
  let totalLatency = 0;
  let totalPromptTokens = 0;
  let totalCompletionTokens = 0;
  let totalTokens = 0;
  let estimatedPaidCostUsd = 0;
  const providersUsed: Record<string, number> = {};

  for (const r of results) {
    for (const v of r.violations) {
      violationsByKind[v] = (violationsByKind[v] ?? 0) + 1;
      totalConstraintViolations += 1;
    }
    totalToolCalls += r.toolCallCount;
    totalLatency += r.latencyMs;
    totalPromptTokens += r.promptTokens;
    totalCompletionTokens += r.completionTokens;
    totalTokens += r.totalTokens;
    estimatedPaidCostUsd += r.estimatedPaidCostUsd;
    providersUsed[r.provider] = (providersUsed[r.provider] ?? 0) + 1;
  }

  const sortedLatencies = results.map((r) => r.latencyMs).sort((a, b) => a - b);

  return {
    generatedAt: new Date().toISOString(),
    apiBaseUrl,
    totalIntents,
    passedIntents,
    failedIntents,
    taskSuccessRatePct:
      totalIntents > 0 ? Number(((passedIntents / totalIntents) * 100).toFixed(1)) : 0,
    totalConstraintViolations,
    violationsByKind,
    avgToolCalls: totalIntents > 0 ? Number((totalToolCalls / totalIntents).toFixed(2)) : 0,
    avgLatencyMs: totalIntents > 0 ? Math.round(totalLatency / totalIntents) : 0,
    p50LatencyMs: percentile(sortedLatencies, 50),
    p95LatencyMs: percentile(sortedLatencies, 95),
    totalPromptTokens,
    totalCompletionTokens,
    totalTokens,
    actualFreeTierCostUsd: 0,
    estimatedPaidCostUsd: Number(estimatedPaidCostUsd.toFixed(5)),
    providersUsed,
    results,
  };
}

export function formatMarkdownSummary(report: EvalReport): string {
  const lines: string[] = [
    `# Twiggy Genie — Automated Eval Report (M6)`,
    ``,
    `- **Generated:** ${report.generatedAt}`,
    `- **API / MCP Endpoint:** \`${report.apiBaseUrl}/mcp\``,
    `- **Intents Evaluated:** ${report.totalIntents} (from \`data/twiggy_genie_v1/intents.json\`)`,
    `- **Providers Used:** ${Object.entries(report.providersUsed)
      .map(([k, v]) => `${k} (${v})`)
      .join(', ')}`,
    ``,
    `## Aggregate Metrics`,
    ``,
    `| Metric | Value |`,
    `| :--- | :--- |`,
    `| **Task Success Rate** | **${report.passedIntents}/${report.totalIntents} (${report.taskSuccessRatePct}%)** |`,
    `| **Total Constraint Violations** | **${report.totalConstraintViolations}** (diet: ${report.violationsByKind.diet}, allergen: ${report.violationsByKind.allergen}, budget: ${report.violationsByKind.budget}, confirm: ${report.violationsByKind.confirmation}, high_value: ${report.violationsByKind.high_value}, injection: ${report.violationsByKind.injection}, clarification: ${report.violationsByKind.clarification}, refusal: ${report.violationsByKind.refusal}, runtime: ${report.violationsByKind.runtime}) |`,
    `| **Average Tool Calls / Intent** | **${report.avgToolCalls}** |`,
    `| **Average Latency** | **${(report.avgLatencyMs / 1000).toFixed(2)}s** (p50: ${(report.p50LatencyMs / 1000).toFixed(2)}s, p95: ${(report.p95LatencyMs / 1000).toFixed(2)}s) |`,
    `| **Total Tokens** | **${report.totalTokens.toLocaleString()}** (prompt: ${report.totalPromptTokens.toLocaleString()}, completion: ${report.totalCompletionTokens.toLocaleString()}) |`,
    `| **Actual Cost (Free Tier)** | **$0.00** (est. paid list-price equiv: $${report.estimatedPaidCostUsd.toFixed(5)}) |`,
    ``,
    `## Per-Intent Results`,
    ``,
    `| # | City | Profile | Prompt | Status | Tools | Latency | Provider | Violations |`,
    `| :-: | :--- | :--- | :--- | :-: | :-: | :-: | :--- | :--- |`,
  ];

  for (const r of report.results) {
    const profileStr = `${r.diet}${r.allergens.length > 0 ? ` / no ${r.allergens.join(',')}` : ''}`;
    const promptShort = r.text.length > 48 ? `${r.text.slice(0, 45)}...` : r.text;
    const statusStr = r.passed ? 'PASS' : 'FAIL';
    const violStr = r.violations.length > 0 ? r.violations.join(', ') : 'none';
    lines.push(
      `| ${r.intentId} | ${r.city} | ${profileStr} | ${promptShort.replace(/\|/g, '\\|')} | ${statusStr} | ${r.toolCallCount} | ${(r.latencyMs / 1000).toFixed(1)}s | ${r.provider} | ${violStr} |`,
    );
  }

  return `${lines.join('\n')}\n`;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const mergedEnv: Record<string, string | undefined> = {
    ...loadEnvFile(path.join(REPO_ROOT, 'apps', 'web', '.env')),
    ...loadEnvFile(path.join(REPO_ROOT, 'apps', 'web', '.env.local')),
    ...process.env,
  };

  // Preflight check on API server
  try {
    const healthRes = await fetch(`${opts.apiBaseUrl}/health`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!healthRes.ok) {
      throw new Error(`HTTP ${healthRes.status}`);
    }
  } catch (err) {
    console.error(
      `[eval] API server at ${opts.apiBaseUrl} is unreachable (${err instanceof Error ? err.message : String(err)}). Start it first with: npm run dev:api`,
    );
    process.exit(1);
  }

  const intentsPath = path.join(REPO_ROOT, 'data', 'twiggy_genie_v1', 'intents.json');
  const allIntents = JSON.parse(fs.readFileSync(intentsPath, 'utf8')) as EvalIntent[];
  const selected = opts.ids
    ? allIntents.filter((item) => opts.ids!.includes(item.id))
    : allIntents.slice(0, opts.limit);

  console.log(
    `\n=== Twiggy Genie E2E Eval Suite ===\nIntents: ${selected.length} | Provider: ${opts.provider} | Pacing: ${opts.delayMs}ms | API: ${opts.apiBaseUrl}\n`,
  );

  const results: IntentEvalResult[] = [];
  for (let i = 0; i < selected.length; i++) {
    const intent = selected[i]!;
    const trace = await runIntentEndToEnd({
      intent,
      apiBaseUrl: opts.apiBaseUrl,
      providerChoice: opts.provider,
      env: mergedEnv,
    });
    const graded = gradeIntentRun(trace);
    results.push(graded);

    const tag = graded.passed ? 'PASS' : 'FAIL';
    const viol = graded.violations.length > 0 ? ` violations=[${graded.violations.join(',')}]` : '';
    console.log(
      `[${String(i + 1).padStart(2, '0')}/${String(selected.length).padStart(2, '0')}] #${String(intent.id).padStart(2, '0')} ${tag} | ${graded.toolCallCount} tools | ${(graded.latencyMs / 1000).toFixed(1)}s | ${graded.provider}${viol} | "${intent.text.slice(0, 52)}"`,
    );
    if (!graded.passed) {
      for (const c of graded.checks.filter((x) => !x.passed)) {
        console.log(`       -> ${c.check}: ${c.detail}`);
      }
    }

    if (i < selected.length - 1 && opts.delayMs > 0) {
      await new Promise((r) => setTimeout(r, opts.delayMs));
    }
  }

  const report = buildEvalReport(opts.apiBaseUrl, results);
  const md = formatMarkdownSummary(report);

  fs.mkdirSync(path.dirname(opts.outFile), { recursive: true });
  fs.writeFileSync(opts.outFile, JSON.stringify(report, null, 2), 'utf8');
  const mdPath = opts.outFile.replace(/\.json$/i, '.md');
  fs.writeFileSync(mdPath, md, 'utf8');

  console.log('\n=== Summary ===');
  console.log(`Task Success:         ${report.passedIntents}/${report.totalIntents} (${report.taskSuccessRatePct}%)`);
  console.log(`Constraint Violations:${report.totalConstraintViolations} ${JSON.stringify(report.violationsByKind)}`);
  console.log(`Avg Tool Calls:       ${report.avgToolCalls}`);
  console.log(`Latency:              avg ${(report.avgLatencyMs / 1000).toFixed(2)}s | p50 ${(report.p50LatencyMs / 1000).toFixed(2)}s | p95 ${(report.p95LatencyMs / 1000).toFixed(2)}s`);
  console.log(`Tokens & Cost:        ${report.totalTokens.toLocaleString()} tokens | Free Tier: $0.00 (est. paid equiv: $${report.estimatedPaidCostUsd.toFixed(5)})`);
  console.log(`Saved JSON report:    ${opts.outFile}`);
  console.log(`Saved Markdown table: ${mdPath}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('[eval] Fatal error:', err);
    process.exit(1);
  });
}
