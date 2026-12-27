'use client';

import { CITIES, KNOWN_ALLERGENS, type City, type DietType } from '@twiggy/shared';
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Breadcrumbs, SmartBackButton } from '@/components/NavigationChrome';
import { useApp } from '@/context/AppContext';
import { PUBLIC_API_URL } from '@/lib/api-client';

type ClientTab = 'claude' | 'cursor' | 'inspector' | 'curl';

interface DiscoveredTool {
  name: string;
  description: string;
  parameters: string[];
  required: string[];
}

interface McpTestResult {
  ok: boolean;
  endpoint?: string;
  latencyMs?: number;
  serverInfo?: { name?: string; version?: string };
  tools?: DiscoveredTool[];
  sampleCall?: { toolName: string; isError: boolean; output: unknown } | null;
  error?: string;
}

export default function McpConnectPage() {
  const { token: sessionToken, profile, isAuthenticated, showToast } = useApp();

  const [tokenSource, setTokenSource] = useState<'session' | 'eval'>(() =>
    isAuthenticated ? 'session' : 'eval',
  );
  const [evalToken, setEvalToken] = useState<string | null>(null);
  const [evalSummary, setEvalSummary] = useState<string | null>(null);
  const [showRawToken, setShowRawToken] = useState(false);

  // Eval token minter form state
  const [evalDiet, setEvalDiet] = useState<DietType>('veg');
  const [evalCity, setEvalCity] = useState<City>('Bengaluru');
  const [evalBudget, setEvalBudget] = useState<string>('500');
  const [evalAllergens, setEvalAllergens] = useState<string[]>(['peanut']);
  const [mintBusy, setMintBusy] = useState(false);
  const [mintError, setMintError] = useState<string | null>(null);

  // Live MCP test state
  const [testingProbe, setTestingProbe] = useState<'view_cart' | 'search_restaurants' | null>(null);
  const [testResult, setTestResult] = useState<McpTestResult | null>(null);

  // Config snippets state
  const [activeTab, setActiveTab] = useState<ClientTab>('claude');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const effectiveSource: 'session' | 'eval' =
    tokenSource === 'session' && sessionToken ? 'session' : 'eval';
  const activeToken = effectiveSource === 'session' ? sessionToken : evalToken;
  const mcpEndpoint = `${PUBLIC_API_URL.replace(/\/+$/, '')}/mcp`;

  function toggleEvalAllergen(allergen: string) {
    setEvalAllergens((prev) =>
      prev.includes(allergen) ? prev.filter((a) => a !== allergen) : [...prev, allergen],
    );
  }

  async function handleCopy(key: string, text: string, toastMessage: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showToast(toastMessage);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      showToast('Unable to access clipboard — copy manually from the code box.', 'error');
    }
  }

  async function handleMintEvalToken(e: React.FormEvent) {
    e.preventDefault();
    setMintBusy(true);
    setMintError(null);
    const parsedBudget = Math.max(100, Math.min(20000, Number(evalBudget) || 500));

    try {
      const res = await fetch(`${PUBLIC_API_URL}/api/eval/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          diet: evalDiet,
          allergens: evalAllergens,
          city: evalCity,
          budget: parsedBudget,
        }),
      });
      const data = (await res.json()) as {
        token?: string;
        error?: { message?: string };
      };
      if (!res.ok || !data.token) {
        throw new Error(data.error?.message || `Mint failed (${res.status})`);
      }
      setEvalToken(data.token);
      setTokenSource('eval');
      setEvalSummary(
        `${evalDiet.toUpperCase()} · ${evalCity} · Budget ₹${parsedBudget}${
          evalAllergens.length > 0 ? ` · No ${evalAllergens.join(', ')}` : ''
        }`,
      );
      setTestResult(null);
      showToast('Fresh eval Bearer token minted!');
    } catch (err) {
      setMintError(err instanceof Error ? err.message : 'Could not mint test token.');
    } finally {
      setMintBusy(false);
    }
  }

  async function handleRunMcpTest(probeTool: 'view_cart' | 'search_restaurants') {
    if (!activeToken) {
      showToast('Mint a test token or sign in first to test /mcp.', 'error');
      return;
    }
    setTestingProbe(probeTool);
    try {
      const res = await fetch('/api/mcp-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: activeToken, probeTool }),
      });
      const json = (await res.json()) as McpTestResult;
      setTestResult(json);
      if (json.ok) {
        showToast(
          `MCP connected! Discovered ${json.tools?.length ?? 0} tools in ${json.latencyMs ?? 0}ms.`,
        );
      } else {
        showToast(json.error || 'MCP connection test failed.', 'error');
      }
    } catch (err) {
      setTestResult({
        ok: false,
        endpoint: mcpEndpoint,
        error: err instanceof Error ? err.message : 'Network error calling /api/mcp-test.',
      });
    } finally {
      setTestingProbe(null);
    }
  }

  const displayTokenForSnippet = activeToken || '<YOUR_BEARER_TOKEN>';

  const snippets = useMemo(() => {
    const claudeJson = JSON.stringify(
      {
        mcpServers: {
          'twiggy-genie': {
            command: 'npx',
            args: [
              '-y',
              'mcp-remote',
              mcpEndpoint,
              '--header',
              `Authorization: Bearer ${displayTokenForSnippet}`,
            ],
          },
        },
      },
      null,
      2,
    );

    const cursorJson = JSON.stringify(
      {
        mcpServers: {
          'twiggy-genie': {
            url: mcpEndpoint,
            headers: {
              Authorization: `Bearer ${displayTokenForSnippet}`,
            },
          },
        },
      },
      null,
      2,
    );

    const inspectorCmd = [
      '# 1. Launch the official MCP Inspector UI',
      'npx @modelcontextprotocol/inspector',
      '',
      '# 2. In MCP Inspector:',
      '#    Transport Type : Streamable HTTP',
      `#    URL            : ${mcpEndpoint}`,
      `#    Header         : Authorization: Bearer ${displayTokenForSnippet}`,
    ].join('\n');

    const curlCmd = [
      '# 1. Mint a fresh test user Bearer token',
      `curl -s -X POST "${PUBLIC_API_URL.replace(/\/+$/, '')}/api/eval/token" \\`,
      '  -H "Content-Type: application/json" \\',
      `  -d '{"diet":"${evalDiet}","allergens":${JSON.stringify(evalAllergens)},"city":"${evalCity}","budget":${Number(evalBudget) || 500}}'`,
      '',
      '# 2. Initialize MCP session over Streamable HTTP',
      `curl -s -X POST "${mcpEndpoint}" \\`,
      `  -H "Authorization: Bearer ${displayTokenForSnippet}" \\`,
      '  -H "Content-Type: application/json" \\',
      '  -H "Accept: application/json, text/event-stream" \\',
      '  -d \'{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl","version":"1.0"}}}\'',
    ].join('\n');

    return {
      claude: {
        label: 'Claude Desktop',
        filename: 'claude_desktop_config.json',
        hint: 'Paste into ~/Library/Application Support/Claude/claude_desktop_config.json (macOS) or %APPDATA%\\Claude\\claude_desktop_config.json (Windows), then restart Claude Desktop.',
        code: claudeJson,
      },
      cursor: {
        label: 'Cursor',
        filename: '.cursor/mcp.json',
        hint: 'Save as .cursor/mcp.json in your workspace (or ~/.cursor/mcp.json globally) and reload MCP servers in Cursor Settings.',
        code: cursorJson,
      },
      inspector: {
        label: 'MCP Inspector',
        filename: 'CLI + Streamable HTTP',
        hint: 'Run the official MCP Inspector locally to inspect all 8 tool schemas and run interactive tool calls.',
        code: inspectorCmd,
      },
      curl: {
        label: 'cURL / Eval API',
        filename: 'Terminal',
        hint: 'Automated evaluators can mint fresh per-profile tokens via POST /api/eval/token and authenticate directly against /mcp.',
        code: curlCmd,
      },
    };
  }, [mcpEndpoint, displayTokenForSnippet, evalDiet, evalAllergens, evalCity, evalBudget]);

  const activeSnippet = snippets[activeTab];
  const maskedToken = activeToken
    ? `${activeToken.slice(0, 16)}••••••••••••••••${activeToken.slice(-10)}`
    : null;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 md:pb-16 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SmartBackButton
          label={isAuthenticated ? 'Back to Profile' : 'Back to Home'}
          fallbackHref={isAuthenticated ? '/profile' : '/'}
          preferHistory
        />
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            ...(isAuthenticated ? [{ label: 'Profile', href: '/profile' }] : []),
            { label: 'MCP Connect & Playground' },
          ]}
        />
      </div>

      {/* Header */}
      <div className="rounded-3xl bg-white border border-[#E9E2DA] p-6 sm:p-7 shadow-[0_8px_28px_rgba(37,37,37,0.04)] flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFEFE6] border border-[#F3D2BE] px-3 py-1 text-[11px] font-bold text-[#D94E26]">
            <PlugZap className="w-3.5 h-3.5" />
            Remote Streamable HTTP MCP Server
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111111]">
            Connect Any AI Assistant to Twiggy Genie
          </h1>
          <p className="text-sm text-[#6B6560] leading-relaxed">
            Use your per-user Bearer token (or mint a fresh evaluator profile) to connect{' '}
            <strong className="text-[#252525]">Claude Desktop</strong>,{' '}
            <strong className="text-[#252525]">Cursor</strong>, or{' '}
            <strong className="text-[#252525]">MCP Inspector</strong> directly to{' '}
            <code className="font-mono text-xs bg-[#FFF8F1] border border-[#E9E2DA] px-1.5 py-0.5 rounded text-[#D94E26]">
              {mcpEndpoint}
            </code>
            .
          </p>
        </div>

        <Link
          href="/genie"
          className="self-start lg:self-auto inline-flex items-center gap-1.5 rounded-full bg-[#FFF0EB] hover:bg-[#F36B43] border border-[#F3D2BE] hover:border-[#F36B43] text-[#D94E26] hover:text-white px-4 py-2.5 text-xs font-semibold transition-colors shrink-0"
        >
          <Sparkles className="w-3.5 h-3.5" /> Open Genie Web Chat
        </Link>
      </div>

      {/* Step 1: Bearer Token Studio */}
      <section className="bg-white rounded-2xl border border-[#E9E2DA] p-6 space-y-5 shadow-[0_4px_18px_rgba(37,37,37,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#F36B43]" />
            <h2 className="font-display font-bold text-lg text-[#111111]">
              1. Choose or Mint a Bearer Token
            </h2>
          </div>

          <div className="inline-flex rounded-full bg-[#FFF8F1] border border-[#E9E2DA] p-1 text-xs font-semibold">
            {isAuthenticated && (
              <button
                type="button"
                onClick={() => {
                  setTokenSource('session');
                  setTestResult(null);
                }}
                className={`rounded-full px-3.5 py-1 transition-colors ${
                  effectiveSource === 'session'
                    ? 'bg-[#252525] text-white'
                    : 'text-[#6B6560] hover:text-[#111111]'
                }`}
              >
                My Account Token
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setTokenSource('eval');
                setTestResult(null);
              }}
              className={`rounded-full px-3.5 py-1 transition-colors ${
                effectiveSource === 'eval'
                  ? 'bg-[#252525] text-white'
                  : 'text-[#6B6560] hover:text-[#111111]'
              }`}
            >
              Mint Test Profile Token
            </button>
          </div>
        </div>

        {effectiveSource === 'session' && profile && sessionToken ? (
          <div className="rounded-2xl bg-[#FFF8F1] border border-[#EFE2D5] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534E]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#26845B]" />
                Bound to <strong className="text-[#111111]">{profile.name}</strong> ({profile.email})
                · <strong>{profile.diet.toUpperCase()}</strong> · {profile.city} · Budget ₹
                {profile.budget}
                {profile.allergens.length > 0
                  ? ` · No ${profile.allergens.map((a) => a.replace(/_/g, ' ')).join(', ')}`
                  : ''}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="flex-1 font-mono text-xs bg-white border border-[#E9E2DA] rounded-xl px-3.5 py-2.5 text-[#252525] overflow-x-auto whitespace-nowrap">
                {showRawToken ? sessionToken : maskedToken}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowRawToken((v) => !v)}
                  className="rounded-xl border border-[#E9E2DA] hover:border-[#252525] bg-white px-3 py-2.5 text-xs font-semibold text-[#57534E] inline-flex items-center gap-1.5 transition-colors"
                >
                  {showRawToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {showRawToken ? 'Hide' : 'Reveal'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy('bearer', sessionToken, 'Bearer token copied to clipboard')
                  }
                  className="rounded-xl bg-[#F36B43] hover:bg-[#E25B34] text-white px-4 py-2.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  {copiedKey === 'bearer' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedKey === 'bearer' ? 'Copied' : 'Copy Token'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleMintEvalToken}
            className="rounded-2xl bg-[#FFF8F1] border border-[#EFE2D5] p-4 sm:p-5 space-y-4"
          >
            <p className="text-xs text-[#6B6560]">
              Calls <code className="font-mono font-semibold text-[#252525]">POST /api/eval/token</code>{' '}
              to create a fresh isolated user with these exact guardrails and return a ready-to-use
              MCP Bearer token.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="eval-diet" className="block text-xs font-semibold text-[#252525] mb-1">
                  Diet
                </label>
                <select
                  id="eval-diet"
                  value={evalDiet}
                  onChange={(e) => setEvalDiet(e.target.value as DietType)}
                  className="w-full rounded-xl border border-[#E9E2DA] bg-white px-3 py-2 text-xs font-medium text-[#252525] focus:outline-none focus:border-[#F36B43]"
                >
                  <option value="veg">Vegetarian</option>
                  <option value="jain">Jain</option>
                  <option value="eggetarian">Eggetarian</option>
                  <option value="nonveg">Non-Vegetarian</option>
                </select>
              </div>

              <div>
                <label htmlFor="eval-city" className="block text-xs font-semibold text-[#252525] mb-1">
                  City
                </label>
                <select
                  id="eval-city"
                  value={evalCity}
                  onChange={(e) => setEvalCity(e.target.value as City)}
                  className="w-full rounded-xl border border-[#E9E2DA] bg-white px-3 py-2 text-xs font-medium text-[#252525] focus:outline-none focus:border-[#F36B43]"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="eval-budget"
                  className="block text-xs font-semibold text-[#252525] mb-1"
                >
                  Default budget (₹)
                </label>
                <input
                  id="eval-budget"
                  type="number"
                  min={100}
                  max={20000}
                  value={evalBudget}
                  onChange={(e) => setEvalBudget(e.target.value)}
                  className="w-full rounded-xl border border-[#E9E2DA] bg-white px-3 py-2 text-xs font-medium text-[#252525] focus:outline-none focus:border-[#F36B43]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-[#252525]">Allergens to block</span>
              <div className="flex flex-wrap gap-1.5">
                {KNOWN_ALLERGENS.map((allergen) => {
                  const selected = evalAllergens.includes(allergen);
                  return (
                    <button
                      key={allergen}
                      type="button"
                      onClick={() => toggleEvalAllergen(allergen)}
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold border transition-colors ${
                        selected
                          ? 'bg-[#252525] border-[#252525] text-white'
                          : 'bg-white border-[#E7DACD] text-[#57534E] hover:border-[#F36B43]'
                      }`}
                    >
                      {selected ? 'No ' : ''}
                      {allergen.replace(/_/g, ' ')}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={mintBusy}
                className="rounded-xl bg-[#F36B43] hover:bg-[#E25B34] disabled:opacity-50 text-white px-4 py-2.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                {mintBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                {mintBusy ? 'Minting...' : evalToken ? 'Mint Another Test Token' : 'Mint Fresh Test Token'}
              </button>
              {mintError && <span className="text-xs text-red-600 font-medium">{mintError}</span>}
            </div>

            {evalToken && (
              <div className="pt-2 border-t border-[#EFE2D5] space-y-2">
                <div className="text-[11px] font-semibold text-[#26845B] inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Active test profile: {evalSummary}
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <div className="flex-1 font-mono text-xs bg-white border border-[#E9E2DA] rounded-xl px-3.5 py-2.5 text-[#252525] overflow-x-auto whitespace-nowrap">
                    {showRawToken ? evalToken : maskedToken}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowRawToken((v) => !v)}
                      className="rounded-xl border border-[#E9E2DA] hover:border-[#252525] bg-white px-3 py-2.5 text-xs font-semibold text-[#57534E] inline-flex items-center gap-1.5"
                    >
                      {showRawToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      {showRawToken ? 'Hide' : 'Reveal'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy('eval-bearer', evalToken, 'Test Bearer token copied!')
                      }
                      className="rounded-xl bg-[#252525] hover:bg-[#F36B43] text-white px-4 py-2.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      {copiedKey === 'eval-bearer' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedKey === 'eval-bearer' ? 'Copied' : 'Copy Token'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </form>
        )}
      </section>

      {/* Step 2: Live Test /mcp Connection */}
      <section className="bg-white rounded-2xl border border-[#E9E2DA] p-6 space-y-4 shadow-[0_4px_18px_rgba(37,37,37,0.03)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="font-display font-bold text-lg text-[#111111] flex items-center gap-2">
              <Wrench className="w-4 h-4 text-[#F36B43]" />
              2. Live <code className="font-mono text-base">/mcp</code> Connection Test
            </h2>
            <p className="text-xs text-[#6B6560]">
              Runs a real MCP Streamable HTTP handshake, lists all registered tools, and executes a
              live authenticated tool call.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!activeToken || testingProbe !== null}
              onClick={() => void handleRunMcpTest('view_cart')}
              className="rounded-xl bg-[#F36B43] hover:bg-[#E25B34] disabled:opacity-45 text-white px-4 py-2.5 text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors"
            >
              {testingProbe === 'view_cart' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <PlugZap className="w-3.5 h-3.5" />
              )}
              {testingProbe === 'view_cart' ? 'Testing /mcp...' : 'Test /mcp Connection'}
            </button>

            <button
              type="button"
              disabled={!activeToken || testingProbe !== null}
              onClick={() => void handleRunMcpTest('search_restaurants')}
              className="rounded-xl border border-[#E9E2DA] hover:border-[#F36B43] disabled:opacity-45 bg-white text-[#252525] hover:text-[#D94E26] px-3.5 py-2.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              {testingProbe === 'search_restaurants' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-[#F36B43]" />
              )}
              Run Sample Search
            </button>
          </div>
        </div>

        {!activeToken && (
          <p className="text-xs text-[#858585] bg-[#FFF8F1] border border-[#EFE2D5] rounded-xl px-4 py-3">
            Mint a test profile token above (or sign in) to run a live `/mcp` handshake.
          </p>
        )}

        {testResult && (
          <div className="space-y-4 pt-1">
            {testResult.ok ? (
              <>
                <div className="rounded-xl bg-[#EBF7F1] border border-[#26845B]/25 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#1E6C4A]">
                  <span className="inline-flex items-center gap-2 font-semibold">
                    <CheckCircle2 className="w-4 h-4 text-[#26845B]" />
                    Connected to <code className="font-mono">{testResult.endpoint}</code> ·{' '}
                    {testResult.tools?.length ?? 0} MCP tools discovered
                  </span>
                  <span className="font-mono font-bold">{testResult.latencyMs} ms</span>
                </div>

                {testResult.tools && testResult.tools.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {testResult.tools.map((tool) => (
                      <div
                        key={tool.name}
                        className="rounded-xl border border-[#EFE2D5] bg-[#FFF8F1]/60 p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <code className="font-mono text-xs font-bold text-[#D94E26]">
                            {tool.name}
                          </code>
                          <span className="text-[10px] font-semibold text-[#858585]">
                            {tool.parameters.length} params
                          </span>
                        </div>
                        <p className="text-[11px] text-[#57534E] leading-relaxed">
                          {tool.description}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {testResult.sampleCall && (
                  <details className="rounded-xl border border-[#E9E2DA] bg-[#FFFDFB] overflow-hidden" open>
                    <summary className="px-4 py-2.5 text-xs font-semibold text-[#252525] cursor-pointer hover:bg-[#FFF8F1] select-none">
                      Live MCP tool response:{' '}
                      <code className="font-mono text-[#D94E26]">
                        {testResult.sampleCall.toolName}
                      </code>
                    </summary>
                    <pre className="p-4 pt-2 text-[11px] font-mono text-[#252525] overflow-x-auto max-h-72 bg-[#FAF5EE] border-t border-[#EFE2D5]">
                      {JSON.stringify(testResult.sampleCall.output, null, 2)}
                    </pre>
                  </details>
                )}
              </>
            ) : (
              <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 flex items-start gap-2.5 text-xs text-red-800">
                <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">MCP Connection Failed</p>
                  <p className="text-red-700 mt-0.5">{testResult.error}</p>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Step 3: Ready-to-Paste Client Configs */}
      <section className="bg-white rounded-2xl border border-[#E9E2DA] p-6 space-y-4 shadow-[0_4px_18px_rgba(37,37,37,0.03)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-[#F36B43]" />
            <h2 className="font-display font-bold text-lg text-[#111111]">
              3. Ready-to-Paste Client Configs
            </h2>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(snippets) as ClientTab[]).map((tabKey) => (
              <button
                key={tabKey}
                type="button"
                onClick={() => setActiveTab(tabKey)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold border transition-colors ${
                  activeTab === tabKey
                    ? 'bg-[#F36B43] border-[#F36B43] text-white'
                    : 'bg-[#FFF8F1] border-[#E7DACD] text-[#57534E] hover:border-[#F36B43]'
                }`}
              >
                {snippets[tabKey].label}
              </button>
            ))}
          </div>
        </div>

        <p className="text-xs text-[#6B6560]">{activeSnippet.hint}</p>

        <div className="rounded-2xl border border-[#E9E2DA] overflow-hidden bg-[#1E1B18] text-[#FAF5EE]">
          <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between gap-2 text-xs">
            <span className="font-mono text-[#D6CEC5]">{activeSnippet.filename}</span>
            <button
              type="button"
              onClick={() =>
                void handleCopy(
                  `snippet-${activeTab}`,
                  activeSnippet.code,
                  `${activeSnippet.label} config copied!`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-[#F36B43] text-white px-3 py-1 text-[11px] font-semibold transition-colors"
            >
              {copiedKey === `snippet-${activeTab}` ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedKey === `snippet-${activeTab}` ? 'Copied' : 'Copy Config'}
            </button>
          </div>
          <pre className="p-4 text-xs font-mono leading-relaxed overflow-x-auto">
            <code>{activeSnippet.code}</code>
          </pre>
        </div>
      </section>
    </div>
  );
}
