import { getNorthManAiDiagnostics } from '../services/northmanAiOrchestrator.ts';

function main() {
  const diag = getNorthManAiDiagnostics();
  // Safe non-secret summary only — never print env var values or API keys
  console.log(
    JSON.stringify(
      {
        status: diag.anyLiveProviderConfigured ? 'provider_configured' : 'no_live_provider_configured',
        envPresence: {
          GEMINI_API_KEY: Boolean(process.env.GEMINI_API_KEY?.trim()),
          GROQ_API_KEY: Boolean(process.env.GROQ_API_KEY?.trim()),
          GROQ_MODEL: Boolean(process.env.GROQ_MODEL?.trim()),
          NORTHMAN_AI_PRIMARY_MODEL: Boolean(process.env.NORTHMAN_AI_PRIMARY_MODEL?.trim()),
          NORTHMAN_AI_LITE_MODEL: Boolean(process.env.NORTHMAN_AI_LITE_MODEL?.trim()),
          NORTHMAN_AI_PROVIDER_ORDER: Boolean(process.env.NORTHMAN_AI_PROVIDER_ORDER?.trim()),
          NORTHMAN_AI_MINUTE_LIMIT: Boolean(process.env.NORTHMAN_AI_MINUTE_LIMIT?.trim()),
          NORTHMAN_AI_DAILY_LIMIT: Boolean(process.env.NORTHMAN_AI_DAILY_LIMIT?.trim()),
          NORTHMAN_AI_MAX_OUTPUT_TOKENS: Boolean(process.env.NORTHMAN_AI_MAX_OUTPUT_TOKENS?.trim()),
        },
        diagnostics: diag,
      },
      null,
      2
    )
  );
}

main();
