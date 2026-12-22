'use client';

import { FormEvent, useState } from 'react';
import { VscAdd, VscCopy, VscPlay, VscRemove, VscSparkle } from 'react-icons/vsc';

import styles from '@/styles/SmokeTestingPage.module.css';

interface SmokeStep {
  action: string;
  target: string;
  value?: string;
}

interface SmokeScenario {
  scenarioName: string;
  url: string;
  preconditions: string;
  testData: Record<string, unknown>;
  steps: SmokeStep[];
  expectedResults: string[];
}

const emptyScenario: SmokeScenario = {
  scenarioName: '',
  url: '',
  preconditions: '',
  testData: {},
  steps: [{ action: 'Click', target: '' }],
  expectedResults: [''],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function extractText(result: unknown): string {
  if (!isRecord(result)) return '';
  if (typeof result.output_text === 'string') return result.output_text;
  if (!Array.isArray(result.output)) return '';

  return result.output
    .flatMap((item) => {
      if (!isRecord(item) || !Array.isArray(item.content)) return [];
      return item.content.flatMap((content) =>
        isRecord(content) && typeof content.text === 'string' ? [content.text] : [],
      );
    })
    .join('\n')
    .trim();
}

function parseScenario(text: string): SmokeScenario | null {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');

  try {
    const parsed: unknown = JSON.parse(cleaned);
    if (!isRecord(parsed)) return null;
    return {
      scenarioName: typeof parsed.scenarioName === 'string' ? parsed.scenarioName : '',
      url: typeof parsed.url === 'string' ? parsed.url : '',
      preconditions: typeof parsed.preconditions === 'string' ? parsed.preconditions : '',
      testData: isRecord(parsed.testData) ? parsed.testData : {},
      steps: Array.isArray(parsed.steps)
        ? parsed.steps
            .filter(isRecord)
            .map((step) => ({
              action: typeof step.action === 'string' ? step.action : 'Click',
              target: typeof step.target === 'string' ? step.target : '',
              ...(typeof step.value === 'string' ? { value: step.value } : {}),
            }))
        : [{ action: 'Click', target: '' }],
      expectedResults: Array.isArray(parsed.expectedResults)
        ? parsed.expectedResults.filter((result): result is string => typeof result === 'string')
        : [''],
    };
  } catch {
    return null;
  }
}

export default function SmokeTestingPage() {
  const [scenario, setScenario] = useState<SmokeScenario>(emptyScenario);
  const [testDataText, setTestDataText] = useState('{}');
  const [aiBrief, setAiBrief] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [status, setStatus] = useState('');
  const [copied, setCopied] = useState(false);

  const updateScenario = (patch: Partial<SmokeScenario>) =>
    setScenario((current) => ({ ...current, ...patch }));

  const updateStep = (index: number, patch: Partial<SmokeStep>) => {
    setScenario((current) => ({
      ...current,
      steps: current.steps.map((step, stepIndex) =>
        stepIndex === index ? { ...step, ...patch } : step,
      ),
    }));
  };

  const generateScenario = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const brief = aiBrief.trim();
    if (!brief || isGenerating) return;

    setIsGenerating(true);
    setStatus('');
    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_LANGFLOW_ENDPOINT}/api/v1/responses`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': process.env.NEXT_PUBLIC_LANGFLOW_API_KEY || '',
          },
          body: JSON.stringify({
            model:
              process.env.NEXT_PUBLIC_LANGFLOW_FLOW_ID ||
              'b81e9b6e-babd-4d49-8c64-a8cf352c0f91',
            input: `Create a smoke testing scenario from this user request: ${brief}

Return only valid JSON with this exact shape:
{
  "scenarioName": "",
  "url": "",
  "preconditions": "",
  "testData": {},
  "steps": [
    {"action": "Click", "target": "Login Button"},
    {"action": "Type", "target": "Username Field", "value": "test@test.com"}
  ],
  "expectedResults": []
}

Use specific UI targets and realistic test data.`,
            stream: false,
          }),
        },
      );

      if (!response.ok) throw new Error(`The AI service returned an error (${response.status}).`);
      const result: unknown = await response.json();
      const generated = parseScenario(extractText(result));
      if (!generated) throw new Error('The AI returned invalid scenario JSON.');

      setScenario(generated);
      setTestDataText(JSON.stringify(generated.testData, null, 2));
      setStatus('Scenario draft generated');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not generate the scenario.');
    } finally {
      setIsGenerating(false);
    }
  };

  const copyScenario = async () => {
    let testData: Record<string, unknown> = {};
    try {
      const parsed: unknown = JSON.parse(testDataText);
      if (isRecord(parsed)) testData = parsed;
    } catch {
      setStatus('Test data must be valid JSON.');
      return;
    }

    const payload = JSON.stringify({ ...scenario, testData }, null, 2);
    await navigator.clipboard.writeText(payload);
    setCopied(true);
    setStatus('Scenario JSON copied');
    window.setTimeout(() => setCopied(false), 1800);
  };

  const runScenario = () => {
    const targetUrl = scenario.url.trim() || 'https://demoqa.com';
    window.dispatchEvent(
      new CustomEvent('smoke-browser-open', {
        detail: { url: targetUrl },
      }),
    );
    setStatus('Scenario ready for smoke testing');
  };

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <header className={styles.header}>
          <div className={styles.iconWrapper}>
            <VscBeakerIcon />
          </div>
          <div>
            <p className={styles.eyebrow}>Agent</p>
            <h1>Smoke Testing</h1>
            <p>Describe a flow and let AI draft a reusable smoke test scenario.</p>
          </div>
        </header>

        <form className={styles.generator} onSubmit={generateScenario}>
          <span className={styles.sparkle} aria-hidden="true"><VscSparkle /></span>
          <input
            aria-label="Describe the smoke test"
            value={aiBrief}
            onChange={(event) => setAiBrief(event.target.value)}
            placeholder="Describe the flow, for example: test login with a valid account"
          />
          <button type="submit" disabled={!aiBrief.trim() || isGenerating}>
            {isGenerating ? 'Generating...' : 'Generate'}
          </button>
        </form>

        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2>Scenario</h2>
            <span>JSON configuration</span>
          </div>
          <div className={styles.formGrid}>
            <label>
              Scenario name
              <input
                value={scenario.scenarioName}
                onChange={(event) => updateScenario({ scenarioName: event.target.value })}
                placeholder="Valid user login"
              />
            </label>
            <label>
              Application URL
              <input
                type="url"
                value={scenario.url}
                onChange={(event) => updateScenario({ url: event.target.value })}
                placeholder="https://app.example.com"
              />
            </label>
            <label className={styles.fullWidth}>
              Preconditions
              <textarea
                rows={3}
                value={scenario.preconditions}
                onChange={(event) => updateScenario({ preconditions: event.target.value })}
                placeholder="A registered user exists and the application is reachable"
              />
            </label>
            <label className={styles.fullWidth}>
              Test data (JSON)
              <textarea
                className={styles.codeInput}
                rows={5}
                value={testDataText}
                onChange={(event) => setTestDataText(event.target.value)}
                spellCheck={false}
              />
            </label>
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2>Steps</h2>
            <button
              type="button"
              className={styles.addButton}
              onClick={() =>
                setScenario((current) => ({
                  ...current,
                  steps: [...current.steps, { action: 'Click', target: '' }],
                }))
              }
            >
              <VscAdd /> Add step
            </button>
          </div>
          <div className={styles.stepList}>
            {scenario.steps.map((step, index) => (
              <div className={styles.step} key={index}>
                <span className={styles.stepNumber}>{index + 1}</span>
                <select
                  aria-label={`Step ${index + 1} action`}
                  value={step.action}
                  onChange={(event) => updateStep(index, { action: event.target.value })}
                >
                  <option>Click</option>
                  <option>Type</option>
                  <option>Select</option>
                  <option>Navigate</option>
                  <option>Wait</option>
                  <option>Verify</option>
                </select>
                <input
                  aria-label={`Step ${index + 1} target`}
                  value={step.target}
                  onChange={(event) => updateStep(index, { target: event.target.value })}
                  placeholder="Target"
                />
                {step.action !== 'Click' && step.action !== 'Navigate' && (
                  <input
                    aria-label={`Step ${index + 1} value`}
                    value={step.value || ''}
                    onChange={(event) => updateStep(index, { value: event.target.value })}
                    placeholder="Value"
                  />
                )}
                <button
                  type="button"
                  aria-label={`Remove step ${index + 1}`}
                  className={styles.removeButton}
                  onClick={() =>
                    setScenario((current) => ({
                      ...current,
                      steps: current.steps.filter((_, stepIndex) => stepIndex !== index),
                    }))
                  }
                  disabled={scenario.steps.length === 1}
                >
                  <VscRemove />
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2>Expected results</h2>
            <button
              type="button"
              className={styles.addButton}
              onClick={() =>
                setScenario((current) => ({
                  ...current,
                  expectedResults: [...current.expectedResults, ''],
                }))
              }
            >
              <VscAdd /> Add result
            </button>
          </div>
          <div className={styles.resultsList}>
            {scenario.expectedResults.map((result, index) => (
              <div className={styles.result} key={index}>
                <input
                  aria-label={`Expected result ${index + 1}`}
                  value={result}
                  onChange={(event) =>
                    setScenario((current) => ({
                      ...current,
                      expectedResults: current.expectedResults.map((item, itemIndex) =>
                        itemIndex === index ? event.target.value : item,
                      ),
                    }))
                  }
                  placeholder="The user is signed in and redirected to the dashboard"
                />
                <button
                  type="button"
                  aria-label={`Remove expected result ${index + 1}`}
                  className={styles.removeButton}
                  onClick={() =>
                    setScenario((current) => ({
                      ...current,
                      expectedResults: current.expectedResults.filter((_, itemIndex) => itemIndex !== index),
                    }))
                  }
                  disabled={scenario.expectedResults.length === 1}
                >
                  <VscRemove />
                </button>
              </div>
            ))}
          </div>
        </section>

        <footer className={styles.actions}>
          {status && <p role="status">{status}</p>}
          <div>
            <button type="button" className={styles.secondaryButton} onClick={copyScenario}>
              <VscCopy /> {copied ? 'Copied' : 'Copy JSON'}
            </button>
            <button type="button" className={styles.primaryButton} onClick={runScenario}>
              <VscPlay /> Run scenario
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

function VscBeakerIcon() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3" />
      <path d="M7.5 15h9" />
    </svg>
  );
}
