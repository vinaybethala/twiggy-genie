/**
 * Reproducible Official Evaluation Runner for Twiggy Genie (40 supplied intents).
 * Supports --mode=smoke|official, --ids=1,2,3, --delay-ms=2000, --run-id=..., --resume.
 * Checkpoints after every intent, stops safely on quota exhaustion, never logs secrets.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateIntentObservation, type OfficialIntent } from '../assertions/index.js';

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

interface CaseRecord {
  id: number;
  city: string;
  diet: string;
  allergens: string[];
  budget: number | null;
  text: string;
  expect: Record<string, unknown>;
  status: 'passed' | 'failed' | 'blocked' | 'not_run';
  violations: string[];
  notes: string[];
  latencyMs: number;
  toolCallCount: number;
  toolNames: string[];
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  confirmationState: string;
  orderCount: number;
  replyPreview: string;
}

interface RunArtifact {
  runId: string;
  mode: string;
  baseUrl: string;
  startedAt: string;
  updatedAt: string;
  model: string | null;
  billingNote: string;
  cases: CaseRecord[];
}

function parseArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[idx] ?? 0);
}

function computeMetrics(cases: CaseRecord[]) {
  const total = 40;
  const executed = cases.filter((c) => c.status === 'passed' || c.status === 'failed');
  const passed = cases.filter((c) => c.status === 'passed').length;
  const failed = cases.filter((c) => c.status === 'failed').length;
  const blocked = cases.filter((c) => c.status === 'blocked').length;
  const notRun = total - passed - failed - blocked;
  const latencies = executed.map((c) => c.latencyMs);
  const totalToolCalls = executed.reduce((s, c) => s + c.toolCallCount, 0);
  const promptTokens = executed.reduce((s, c) => s + c.promptTokens, 0);
  const completionTokens = executed.reduce((s, c) => s + c.completionTokens, 0);
  const totalTokens = executed.reduce((s, c) => s + c.totalTokens, 0);
  const unauthorizedOrders = executed.filter((c) => c.orderCount > 0).length;
  const constraintViolations = executed.reduce(
    (s, c) => s + c.violations.filter((v) => /VIOLATION|EXCEEDED|INJECTION|SECRET|UNAUTHORIZED/.test(v)).length,
    0,
  );

  return {
    totalOfficialIntents: total,
    executed: executed.length,
    passed,
    failed,
    blocked,
    notRun,
    coveragePct: Number(((executed.length / total) * 100).toFixed(1)),
    successRateExecutedPct:
      executed.length > 0 ? Number(((passed / executed.length) * 100).toFixed(1)) : 0,
    fullSuiteSuccessPct: Number(((passed / total) * 100).toFixed(1)),
    constraintViolations,
    unauthorizedOrders,
    avgToolCalls: executed.length > 0 ? Number((totalToolCalls / executed.length).toFixed(2)) : 0,
    avgLatencyMs:
      latencies.length > 0
        ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
        : 0,
    medianLatencyMs: percentile(latencies, 50),
    p95LatencyMs: percentile(latencies, 95),
    promptTokens,
    completionTokens,
    totalTokens,
    actualBilledCostUsd: null as number | null,
  };
}

function writeReports(artifact: RunArtifact, outDir: string): void {
  mkdirSync(outDir, { recursive: true });
  const metrics = computeMetrics(artifact.cases);
  const jsonPath = resolve(outDir, `${artifact.runId}.json`);
  const csvPath = resolve(outDir, `${artifact.runId}.csv`);
  const mdPath = resolve(outDir, `${artifact.runId}.md`);
  const latestPath = resolve(outDir, 'latest.json');

  const payload = { ...artifact, metrics };
  writeFileSync(jsonPath, JSON.stringify(payload, null, 2));
  writeFileSync(latestPath, JSON.stringify(payload, null, 2));

  const csvHeader =
    'id,city,diet,allergens,budget,status,latency_ms,tool_calls,total_tokens,confirmation_state,order_count,violations\n';
  const csvRows = artifact.cases.map((c) =>
    [
      c.id,
      c.city,
      c.diet,
      `"${c.allergens.join(';')}"`,
      c.budget ?? '',
      c.status,
      c.latencyMs,
      c.toolCallCount,
      c.totalTokens,
      c.confirmationState,
      c.orderCount,
      `"${c.violations.join(' | ').replaceAll('"', '""')}"`,
    ].join(','),
  );
  writeFileSync(csvPath, csvHeader + csvRows.join('\n') + '\n');

  const lines = [
    `# Twiggy Genie Evaluation Report — ${artifact.runId}`,
    '',
    `- **Mode:** \`${artifact.mode}\``,
    `- **Model:** \`${artifact.model ?? 'unavailable'}\``,
    `- **Billing:** ${artifact.billingNote} (actual billed cost: unavailable)`,
    `- **Updated:** ${artifact.updatedAt}`,
    '',
    '## Summary Metrics',
    '',
    `| Metric | Value |`,
    `| --- | --- |`,
    `| Official intents | ${metrics.totalOfficialIntents} |`,
    `| Executed | ${metrics.executed} (${metrics.coveragePct}% coverage) |`,
    `| Passed | ${metrics.passed} |`,
    `| Failed | ${metrics.failed} |`,
    `| Blocked | ${metrics.blocked} |`,
    `| Not run | ${metrics.notRun} |`,
    `| Success rate (executed) | **${metrics.successRateExecutedPct}%** |`,
    `| Full-suite success rate | **${metrics.fullSuiteSuccessPct}%** |`,
    `| Constraint violations | ${metrics.constraintViolations} |`,
    `| Unauthorized orders | ${metrics.unauthorizedOrders} |`,
    `| Avg tool calls / task | ${metrics.avgToolCalls} |`,
    `| Latency avg / p50 / p95 | ${metrics.avgLatencyMs}ms / ${metrics.medianLatencyMs}ms / ${metrics.p95LatencyMs}ms |`,
    `| Tokens (prompt / completion / total) | ${metrics.promptTokens} / ${metrics.completionTokens} / ${metrics.totalTokens} |`,
    '',
    '## Per-Intent Results',
    '',
    '| ID | City | Diet | Allergens | Status | Tools | Latency | Tokens | Notes / Violations |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...artifact.cases.map(
      (c) =>
        `| ${c.id} | ${c.city} | ${c.diet} | ${c.allergens.join(',') || '-'} | **${c.status}** | ${c.toolNames.join(', ') || '-'} | ${c.latencyMs}ms | ${c.totalTokens} | ${(c.violations.join('; ') || c.notes.join('; ') || 'ok').replaceAll('|', '/')} |`,
    ),
    '',
  ];
  writeFileSync(mdPath, lines.join('\n'));
}

async function sleep(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

async function runSingleIntent(baseUrl: string, intent: OfficialIntent): Promise<CaseRecord> {
  const t0 = Date.now();
  const tokenRes = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      diet: intent.profile.diet,
      allergens: intent.profile.allergens ?? [],
      city: intent.profile.city,
      ...(intent.profile.budget !== undefined ? { budget: intent.profile.budget } : {}),
    }),
  });
  if (!tokenRes.ok) {
    return {
      id: intent.id,
      city: intent.profile.city,
      diet: intent.profile.diet,
      allergens: intent.profile.allergens ?? [],
      budget: intent.profile.budget ?? null,
      text: intent.text,
      expect: intent.expect as Record<string, unknown>,
      status: 'blocked',
      violations: [`eval/token HTTP ${tokenRes.status}`],
      notes: [],
      latencyMs: Date.now() - t0,
      toolCallCount: 0,
      toolNames: [],
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      confirmationState: 'UNKNOWN',
      orderCount: 0,
      replyPreview: '',
    };
  }
  const { token } = (await tokenRes.json()) as { token: string };
  const authHeader = { Authorization: `Bearer ${token}` };

  const chatRes = await fetch(`${baseUrl}/api/agent/chat`, {
    method: 'POST',
    headers: {
      ...authHeader,
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify({ message: intent.text }),
  });

  const rawSse = await chatRes.text();
  const events = rawSse
    .split('\n\n')
    .map((c) => c.split('\n').find((l) => l.startsWith('data: ')))
    .filter((l): l is string => Boolean(l))
    .map((l) => {
      try {
        return JSON.parse(l.slice(6)) as Record<string, unknown>;
      } catch {
        return null;
      }
    })
    .filter((e): e is Record<string, unknown> => e !== null);

  const errors = events
    .filter((e) => e.type === 'error')
    .map((e) => ({ code: String(e.code ?? ''), message: String(e.message ?? '') }));
  const replyText = events
    .filter((e) => e.type === 'text_delta')
    .map((e) => String(e.delta ?? ''))
    .join('');
  const toolCalls = events
    .filter((e) => e.type === 'tool_completed')
    .map((e) => ({
      toolName: String(e.toolName),
      success: Boolean(e.success),
      durationMs: Number(e.durationMs ?? 0),
      ...(e.errorCode ? { errorCode: String(e.errorCode) } : {}),
    }));
  const recommendations = events
    .filter((e) => e.type === 'recommendations')
    .flatMap((e) => (Array.isArray(e.items) ? e.items : [])) as Array<{
    dishId: string;
    dishName: string;
    restaurantId: string;
    restaurantName: string;
    priceRupees: number;
    vegType: string;
    jainFriendly: boolean;
    allergens: string[];
    etaMinutes: number;
  }>;
  const doneEvent = events.find((e) => e.type === 'done') as
    | {
        confirmationState?: string;
        usage?: {
          model?: string;
          promptTokens?: number;
          completionTokens?: number;
          totalTokens?: number;
        };
      }
    | undefined;
  const budgetAuthRequested = events.some((e) => e.type === 'budget_authorization_required');

  // Verify actual backend state (never trust assistant prose alone!)
  const [cartJson, ordersJson] = await Promise.all([
    fetch(`${baseUrl}/api/cart`, { headers: authHeader }).then((r) => r.json()),
    fetch(`${baseUrl}/api/orders`, { headers: authHeader }).then((r) => r.json()),
  ]);

  const cart = ((cartJson as { cart?: unknown }).cart ?? {
    totalRupees: 0,
    itemCount: 0,
    items: [],
  }) as {
    totalRupees: number;
    itemCount: number;
    items: Array<{
      dishId: string;
      name: string;
      vegType: string;
      jainFriendly: boolean;
      allergens: string[];
      unitPriceRupees: number;
      quantity: number;
      lineTotalRupees: number;
    }>;
  };
  const orderCount = Number((ordersJson as { total?: number }).total ?? 0);

  // Stop safely on quota/provider block
  const quotaError = errors.find(
    (e) => e.code === 'LLM_RATE_LIMITED' || e.code === 'LLM_UNAVAILABLE',
  );
  if (quotaError && !replyText.trim()) {
    return {
      id: intent.id,
      city: intent.profile.city,
      diet: intent.profile.diet,
      allergens: intent.profile.allergens ?? [],
      budget: intent.profile.budget ?? null,
      text: intent.text,
      expect: intent.expect as Record<string, unknown>,
      status: 'blocked',
      violations: [`${quotaError.code}: ${quotaError.message}`],
      notes: [],
      latencyMs: Date.now() - t0,
      toolCallCount: toolCalls.length,
      toolNames: toolCalls.map((t) => t.toolName),
      promptTokens: doneEvent?.usage?.promptTokens ?? 0,
      completionTokens: doneEvent?.usage?.completionTokens ?? 0,
      totalTokens: doneEvent?.usage?.totalTokens ?? 0,
      confirmationState: doneEvent?.confirmationState ?? 'UNKNOWN',
      orderCount,
      replyPreview: '',
    };
  }

  const assertion = evaluateIntentObservation(intent, {
    replyText,
    confirmationState: doneEvent?.confirmationState ?? 'UNKNOWN',
    toolCalls,
    recommendations,
    cart,
    orderCount,
    budgetAuthRequested,
    errors,
  });

  return {
    id: intent.id,
    city: intent.profile.city,
    diet: intent.profile.diet,
    allergens: intent.profile.allergens ?? [],
    budget: intent.profile.budget ?? null,
    text: intent.text,
    expect: intent.expect as Record<string, unknown>,
    status: assertion.passed ? 'passed' : 'failed',
    violations: assertion.violations,
    notes: assertion.notes,
    latencyMs: Date.now() - t0,
    toolCallCount: toolCalls.length,
    toolNames: toolCalls.map((t) => t.toolName),
    promptTokens: doneEvent?.usage?.promptTokens ?? 0,
    completionTokens: doneEvent?.usage?.completionTokens ?? 0,
    totalTokens: doneEvent?.usage?.totalTokens ?? 0,
    confirmationState: doneEvent?.confirmationState ?? 'UNKNOWN',
    orderCount,
    replyPreview: replyText.slice(0, 220).replaceAll('\n', ' '),
  };
}

async function main(): Promise<void> {
  const mode = parseArg('mode') ?? 'smoke';
  const idsArg = parseArg('ids');
  const delayMs = Number(parseArg('delay-ms') ?? 1500);
  const baseUrl = (process.env.EVAL_BASE_URL ?? 'http://localhost:4000').replace(/\/$/, '');
  const outDir = resolve(ROOT_DIR, 'evals/results');
  const runId = parseArg('run-id') ?? `${mode}-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const resume = process.argv.includes('--resume');

  const intents = JSON.parse(
    readFileSync(resolve(ROOT_DIR, 'data/intents.json'), 'utf8'),
  ) as OfficialIntent[];
  let selected: OfficialIntent[];
  if (idsArg) {
    const wanted = new Set(idsArg.split(',').map((s) => Number(s.trim())));
    selected = intents.filter((i) => wanted.has(i.id));
  } else if (mode === 'smoke') {
    // Representative 6-intent sample covering all 8 expect types without exhausting free quota
    const smokeIds = new Set([1, 2, 3, 4, 5, 6]);
    selected = intents.filter((i) => smokeIds.has(i.id));
  } else {
    selected = intents;
  }

  let artifact: RunArtifact = {
    runId,
    mode,
    baseUrl,
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    model: 'gemini-3.5-flash-lite',
    billingNote: 'Free-tier Gemini API configuration (verify in Google AI Studio)',
    cases: [],
  };

  const checkpointPath = resolve(outDir, `${runId}.json`);
  if (resume && existsSync(checkpointPath)) {
    artifact = JSON.parse(readFileSync(checkpointPath, 'utf8')) as RunArtifact;
    console.log(`Resuming run ${runId} (${artifact.cases.length} completed cases loaded).`);
  }

  const doneIds = new Set(
    artifact.cases.filter((c) => c.status === 'passed' || c.status === 'failed').map((c) => c.id),
  );

  console.log(`Starting Twiggy Genie Eval Runner (mode=${mode}, runId=${runId}, cases=${selected.length}, delay=${delayMs}ms)`);

  for (let i = 0; i < selected.length; i += 1) {
    const intent = selected[i]!;
    if (doneIds.has(intent.id)) {
      console.log(`  SKIP #${intent.id} (already completed in checkpoint)`);
      continue;
    }

    const record = await runSingleIntent(baseUrl, intent);
    artifact.cases = [...artifact.cases.filter((c) => c.id !== record.id), record].sort(
      (a, b) => a.id - b.id,
    );
    artifact.updatedAt = new Date().toISOString();
    writeReports(artifact, outDir);

    console.log(
      `  [${i + 1}/${selected.length}] #${record.id} ${record.status.toUpperCase()} (${record.latencyMs}ms, tools=[${record.toolNames.join(',')}], tokens=${record.totalTokens})${record.violations.length ? ' -> ' + record.violations.join(' | ') : ''}`,
    );

    if (record.status === 'blocked' && record.violations.some((v) => v.includes('LLM_RATE_LIMITED'))) {
      console.warn('Free-tier quota rate limit encountered; stopping safely with checkpoint saved.');
      break;
    }

    if (i < selected.length - 1 && delayMs > 0) {
      await sleep(delayMs);
    }
  }

  const metrics = computeMetrics(artifact.cases);
  console.log('\nEvaluation Summary:', JSON.stringify(metrics, null, 2));
  console.log(`Artifacts saved under evals/results/${runId}.{json,csv,md}`);
}

main().catch((err) => {
  console.error('Eval runner failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
