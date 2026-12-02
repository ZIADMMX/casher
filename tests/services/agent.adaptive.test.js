const { askAgent } = require('../../electron/services/agent/agent.service');
const { TOOLS } = require('../../electron/services/agent/tools');
const { runTurn } = require('../../ai-agent-standalone/legacy-agent-service/src/turn');

const call = (id, name, args) => ({
  id,
  type: 'function',
  function: { name, arguments: JSON.stringify(args) },
});

function scripted(...messages) {
  const queue = [...messages];
  const seen = [];
  const callLlm = async ({ tools, messages: sent }) => {
    seen.push({ tools: tools.map((t) => t.name), sent });
    return queue.shift() || { role: 'assistant', content: 'تم' };
  };
  const turn = (body) => runTurn(body, { callLlm, env: { AGENT_LLM_URL: 'http://x', AGENT_LLM_KEY: 'k' } });
  return { turn, seen };
}

describe('AI agent adaptive tools integration', () => {
  test('agent calls getAdaptiveAdminRecommendations and returns smart suggestions', async () => {
    const { turn, seen } = scripted(
      {
        role: 'assistant',
        content: null,
        tool_calls: [call('c1', 'getAdaptiveAdminRecommendations', { limit: 3 })],
      },
      {
        role: 'assistant',
        content: 'لديك مقترحات لروتينك اليوم: مراجعة المبيعات وطباعة الباركود.',
      }
    );

    const out = await askAgent(
      { prompt: 'إيه مقترحات شغلي دلوقتي؟' },
      {
        turn,
        can: () => true,
        userId: () => 1,
        sector: () => 'retail',
        llm: () => undefined,
        audit: () => {},
        tools: TOOLS,
      }
    );

    expect(out.reply).toContain('لديك مقترحات لروتينك');
    expect(out.steps).toEqual([{ tool: 'getAdaptiveAdminRecommendations', ok: true }]);

    const toolMsg = seen[1].sent.find((m) => m.role === 'tool');
    const result = JSON.parse(toolMsg.content);
    expect(result).toHaveProperty('recommendations');
    expect(Array.isArray(result.recommendations)).toBe(true);
  });

  test('agent calls checkFinancialAnomaly to verify an irregular transaction amount', async () => {
    const { turn, seen } = scripted(
      {
        role: 'assistant',
        content: null,
        tool_calls: [call('c2', 'checkFinancialAnomaly', { actionType: 'purchase:bill', value: 95000 })],
      },
      {
        role: 'assistant',
        content: 'الفاتورة بمبلغ 95,000 لا توجد بيانات تاريخية كافية لتأكيد شذوذها.',
      }
    );

    const out = await askAgent(
      { prompt: 'هل فاتورة التوريد بمبلغ 95000 طبيعية؟' },
      {
        turn,
        can: () => true,
        userId: () => 1,
        sector: () => 'retail',
        llm: () => undefined,
        audit: () => {},
        tools: TOOLS,
      }
    );

    expect(out.steps).toEqual([{ tool: 'checkFinancialAnomaly', ok: true }]);
    const toolMsg = seen[1].sent.find((m) => m.role === 'tool');
    const result = JSON.parse(toolMsg.content);
    expect(result).toHaveProperty('isAnomaly');
  });
});
