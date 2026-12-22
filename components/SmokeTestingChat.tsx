'use client';

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';

import {
  VscAdd,
  VscClose,
  VscSend,
  VscSparkle,
} from 'react-icons/vsc';

import styles from '@/styles/Chat.module.css';
import MarkdownMessage from './MarkdownMessage';

/* ============================================================
   TYPES
============================================================ */

type FieldType =
  | 'text'
  | 'password'
  | 'url'
  | 'number'
  | 'textarea'
  | 'select'
  | 'checkbox';

type FieldValue = string | number | boolean;

interface FormOption {
  label: string;
  value: string;
}

interface FormField {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  placeholder?: string;
  defaultValue?: FieldValue;
  options?: FormOption[];
}

interface HumanInput {
  id: string;
  type: 'form' | 'confirmation';
  title: string;
  description?: string;
  fields?: FormField[];
  submitLabel?: string;
  toolResponse?: string;
  elicitkit?: {
    specVersion?: string;
    askSet?: unknown;
    token?: string;
    tier?: string;
  };
}

interface ToolCall {
  id: string;
  callId: string;
  index?: number;
  name: string;
  arguments: string;
  output?: string;
  status: 'running' | 'requested' | 'completed';
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  toolCalls?: ToolCall[];
  humanInput?: HumanInput;
  humanInputs?: HumanInput[];
  humanInputStatuses?: Record<string, 'pending' | 'submitted' | 'declined' | 'cancelled'>;
  humanInputStatus?: 'pending' | 'submitted' | 'declined' | 'cancelled';
}

interface ChatProps {
  onClose?: () => void;
}

interface AgentRequest {
  type: 'message' | 'human_input_response';
  text?: string;
  requestId?: string;
  values?: Record<string, FieldValue>;
  elicitkit?: {
    action: 'accept' | 'decline' | 'cancel';
    askSet?: unknown;
    token?: string;
    tier?: string;
    answers?: unknown[];
  };
}

/* ============================================================
   CONFIGURATION
============================================================ */

// const LANGFLOW_ENDPOINT =
//   process.env.NEXT_PUBLIC_LANGFLOW_ENDPOINT || '';

// const LANGFLOW_API_KEY =
//   process.env.NEXT_PUBLIC_LANGFLOW_API_KEY || '';

// const LANGFLOW_FLOW_ID =
//   process.env.NEXT_PUBLIC_LANGFLOW_FLOW_ID ||
//   'b81e9b6e-babd-4d49-8c64-a8cf352c0f91';

const suggestedPrompts = [
  'Create a smoke test for my login page',
  'Test customer registration',
  'Test dashboard functionality',
  'Discover smoke tests for my application',
];

/* ============================================================
   UTILITIES
============================================================ */

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  );
}

function serializeArguments(value: unknown): string {
  if (typeof value === 'string') return value;

  if (value === undefined || value === null) {
    return '';
  }

  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function serializeToolOutput(
  value: unknown,
): string | undefined {
  if (!isRecord(value)) return undefined;

  const structured = isRecord(value.structuredContent)
    ? value.structuredContent
    : null;

  if (structured) {
    return serializeArguments(structured);
  }

  if (Array.isArray(value.content)) {
    const text = value.content
      .filter(
        (item): item is Record<string, unknown> =>
          isRecord(item) && typeof item.text === 'string',
      )
      .map((item) => item.text as string)
      .join('\n');

    if (text) return text;
  }

  const results = isRecord(value.results)
    ? value.results
    : null;

  if (results && typeof results.content === 'string') {
    return results.content;
  }

  const artifact = isRecord(value.artifact)
    ? value.artifact
    : null;

  if (artifact && Array.isArray(artifact.content)) {
    const text = artifact.content
      .filter(
        (item): item is Record<string, unknown> =>
          isRecord(item) && typeof item.text === 'string',
      )
      .map((item) => item.text as string)
      .join('\n');

    if (text) return text;
  }

  return results
    ? serializeArguments(results)
    : undefined;
}

function extractResponseText(result: unknown): string {
  if (!isRecord(result)) return '';

  if (typeof result.output_text === 'string') {
    return result.output_text;
  }

  const parts: string[] = [];

  if (!Array.isArray(result.output)) {
    return '';
  }

  for (const item of result.output) {
    if (
      !isRecord(item) ||
      item.type !== 'message' ||
      !Array.isArray(item.content)
    ) {
      continue;
    }

    for (const content of item.content) {
      if (!isRecord(content)) continue;

      if (
        (content.type === 'output_text' ||
          content.type === 'text') &&
        typeof content.text === 'string'
      ) {
        parts.push(content.text);
      }

      if (
        content.type === 'refusal' &&
        typeof content.refusal === 'string'
      ) {
        parts.push(content.refusal);
      }
    }
  }

  return parts.join('\n').trim();
}

function getResponseError(value: unknown): string | null {
  if (!isRecord(value)) return null;

  if (typeof value.error === 'string') {
    return value.error;
  }

  if (
    isRecord(value.error) &&
    typeof value.error.message === 'string'
  ) {
    return value.error.message;
  }

  return '';
}

/* ============================================================
   HUMAN INPUT VALIDATION
============================================================ */

const validFieldTypes: FieldType[] = [
  'text',
  'password',
  'url',
  'number',
  'textarea',
  'select',
  'checkbox',
];

function parseHumanInput(
  value: unknown,
): HumanInput | null {
  if (!isRecord(value)) return null;

  if (
    value.type !== 'form' &&
    value.type !== 'confirmation'
  ) {
    return null;
  }

  if (
    typeof value.id !== 'string' ||
    !value.id.trim() ||
    typeof value.title !== 'string' ||
    !value.title.trim()
  ) {
    return null;
  }

  const fields: FormField[] = [];

  if (value.type === 'form') {
    if (!Array.isArray(value.fields)) {
      return null;
    }

    for (const raw of value.fields) {
      if (!isRecord(raw)) return null;

      if (
        typeof raw.name !== 'string' ||
        !raw.name.trim() ||
        typeof raw.label !== 'string' ||
        !raw.label.trim() ||
        typeof raw.type !== 'string' ||
        !validFieldTypes.includes(raw.type as FieldType)
      ) {
        return null;
      }

      const type = raw.type as FieldType;

      let options: FormOption[] | undefined;

      if (type === 'select') {
        if (!Array.isArray(raw.options)) {
          return null;
        }

        options = [];

        for (const option of raw.options) {
          if (
            !isRecord(option) ||
            typeof option.label !== 'string' ||
            typeof option.value !== 'string'
          ) {
            return null;
          }

          options.push({
            label: option.label,
            value: option.value,
          });
        }
      }

      const defaultValue =
        typeof raw.defaultValue === 'string' ||
          typeof raw.defaultValue === 'number' ||
          typeof raw.defaultValue === 'boolean'
          ? raw.defaultValue
          : undefined;

      fields.push({
        name: raw.name,
        label: raw.label,
        type,
        required: raw.required === true,
        placeholder:
          typeof raw.placeholder === 'string'
            ? raw.placeholder
            : undefined,
        defaultValue,
        options,
      });
    }

    if (
      new Set(fields.map((field) => field.name)).size !==
      fields.length
    ) {
      return null;
    }
  }

  return {
    id: value.id,
    type: value.type,
    title: value.title,
    description:
      typeof value.description === 'string'
        ? value.description
        : undefined,
    fields,
    submitLabel:
      typeof value.submitLabel === 'string'
        ? value.submitLabel
        : undefined,
  };
}

function parseElicitkitAskSet(
  value: unknown,
  token?: string,
  tier?: string,
): HumanInput | null {
  if (!isRecord(value) || !Array.isArray(value.asks)) {
    return null;
  }

  const fields: FormField[] = [];

  for (const rawAsk of value.asks) {
    if (!isRecord(rawAsk)) return null;
    const spec = isRecord(rawAsk.spec) ? rawAsk.spec : rawAsk;
    const promptObject =
      isRecord(rawAsk.prompt) ? rawAsk.prompt : null;
    const rawType =
      typeof rawAsk.type === 'string'
        ? rawAsk.type
        : typeof spec.type === 'string'
          ? spec.type
          : null;
    if (
        typeof rawAsk.id !== 'string' ||
        !rawAsk.id.trim() ||
        !rawType
    ) {
        return null;
    }

    const prompt =
        typeof rawAsk.prompt === 'string'
          ? rawAsk.prompt
          : promptObject && typeof promptObject.title === 'string'
            ? promptObject.title
            : typeof rawAsk.title === 'string'
              ? rawAsk.title
              : typeof rawAsk.description === 'string'
                ? rawAsk.description
                : rawAsk.id;
    const description =
        typeof rawAsk.help === 'string'
          ? rawAsk.help
          : promptObject && typeof promptObject.description === 'string'
            ? promptObject.description
            : typeof rawAsk.description === 'string'
              ? rawAsk.description
              : undefined;
    let type: FieldType = 'text';
    let options: FormOption[] | undefined;
    let placeholder =
        typeof spec.placeholder === 'string'
          ? spec.placeholder
          : typeof rawAsk.placeholder === 'string'
            ? rawAsk.placeholder
          : undefined;
    let defaultValue: FieldValue | undefined;
    const normalizedType = rawType.toLowerCase().replace(/[_-]/g, '');

    switch (normalizedType) {
        case 'url':
          type = 'url';
          break;
        case 'email':
          type = 'text';
          placeholder = 'name@example.com';
          break;
        case 'password':
          type = 'password';
          break;
        case 'asktext':
        case 'text':
          type = spec.multiline === true ? 'textarea' : 'text';
          break;
        case 'longtext':
          type = 'textarea';
          break;
        case 'askselect': {
          type = spec.multiple === true ? 'textarea' : 'select';
          if (spec.multiple !== true && Array.isArray(spec.options)) {
            options = [];
            for (const option of spec.options) {
              if (typeof option === 'string') {
                options.push({
                  value: option,
                  label: option,
                });
                continue;
              }
              if (!isRecord(option)) return null;
              const value =
                typeof option.value === 'string'
                  ? option.value
                  : typeof option.id === 'string'
                    ? option.id
                    : null;
              if (!value) return null;
              options.push({
                value,
                label:
                  typeof option.label === 'string'
                    ? option.label
                    : value,
              });
            }
            placeholder = 'Select an option';
          } else if (spec.multiple === true) {
            placeholder = 'Enter option IDs separated by commas';
          }
          break;
        }
        case 'select': {
          type = 'select';
          if (Array.isArray(spec.options)) {
            options = spec.options
              .filter(
                (option): option is string =>
                  typeof option === 'string',
              )
              .map((option) => ({
                value: option,
                label: option,
              }));

            if (options.length === 0) return null;
          } else {
            return null;
          }
          break;
        }
        case 'selection': {
          type = 'select';
          if (Array.isArray(spec.options)) {
            options = [];
            for (const option of spec.options) {
              if (typeof option === 'string') {
                options.push({ value: option, label: option });
              } else if (isRecord(option)) {
                const value =
                  typeof option.value === 'string'
                    ? option.value
                    : typeof option.id === 'string'
                      ? option.id
                      : null;
                if (!value) continue;
                options.push({
                  value,
                  label:
                    typeof option.label === 'string'
                      ? option.label
                      : value,
                });
              }
            }
            if (options.length === 0) return null;
          } else {
            return null;
          }
          break;
        }
        case 'askconfirm':
        case 'checkbox':
          type = 'checkbox';
          defaultValue = false;
          break;
        case 'confirm':
          type = 'checkbox';
          defaultValue = false;
          break;
        case 'asknumber':
        case 'number':
        case 'askrating':
        case 'askslider':
          type = 'number';
          break;
        case 'askdate':
        case 'date':
          type = 'text';
          placeholder = spec.time === true
            ? 'YYYY-MM-DDTHH:MM'
            : 'YYYY-MM-DD';
          break;
        case 'askrank':
          type = 'textarea';
          placeholder = 'Enter item IDs in ranked order';
          break;
        case 'askcolor':
          type = 'text';
          placeholder = 'Enter a CSS color';
          break;
        case 'askcodediff':
          type = 'textarea';
          placeholder = 'Enter accepted and rejected hunk IDs';
          break;
        default:
          type = 'textarea';
          placeholder = 'Enter a value';
          break;
    }

    if (
        typeof spec.default === 'string' ||
        typeof spec.default === 'number' ||
        typeof spec.default === 'boolean'
    ) {
        defaultValue = spec.default;
    } else if (
        promptObject &&
        (
          typeof promptObject.default === 'string' ||
          typeof promptObject.default === 'number' ||
          typeof promptObject.default === 'boolean'
        )
    ) {
        defaultValue = promptObject.default as FieldValue;
    } else if (
        promptObject &&
        (
          typeof promptObject.defaultResponse === 'string' ||
          typeof promptObject.defaultResponse === 'number' ||
          typeof promptObject.defaultResponse === 'boolean'
        )
    ) {
        defaultValue = promptObject.defaultResponse as FieldValue;
    } else if (
        typeof rawAsk.default === 'string' ||
        typeof rawAsk.default === 'number' ||
        typeof rawAsk.default === 'boolean'
    ) {
        defaultValue = rawAsk.default;
    } else if (
        typeof rawAsk.defaultValue === 'string' ||
        typeof rawAsk.defaultValue === 'number' ||
        typeof rawAsk.defaultValue === 'boolean'
    ) {
        defaultValue = rawAsk.defaultValue;
    }

    fields.push({
        name: rawAsk.id,
        label: prompt,
        type,
        required:
          typeof rawAsk.required === 'boolean'
            ? rawAsk.required
            : typeof spec.required === 'boolean'
              ? spec.required
              : false,
        placeholder,
        defaultValue,
        options,
    });
  }

  if (
    new Set(fields.map((field) => field.name)).size !==
    fields.length
  ) {
    return null;
  }

  const stableId =
    token ??
    `elicitkit-${typeof value.specVersion === 'string'
      ? value.specVersion
      : 'unknown'}-${fields.map((field) => field.name).join('|')}`;

  return {
    id: stableId,
    type: 'form',
    title: 'Elicitkit input required',
    description: `${fields.length} typed question${fields.length === 1 ? '' : 's'} require your response.`,
    fields,
    submitLabel: 'Submit to Elicitkit',
    elicitkit: {
        specVersion:
          typeof value.specVersion === 'string'
            ? value.specVersion
            : undefined,
        askSet: value,
        token,
        tier,
    },
  };
}

function extractElicitkitAskSet(
  value: unknown,
): { askSet: unknown; token?: string; tier?: string } | null {
  const extracted = extractElicitkitAskSets(value);
  return extracted[0] ?? null;
}

function extractElicitkitAskSets(
  value: unknown,
): Array<{ askSet: unknown; token?: string; tier?: string }> {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    try {
      return extractElicitkitAskSets(JSON.parse(trimmed));
    } catch {
      const results: Array<{ askSet: unknown; token?: string; tier?: string }> = [];
      let start = -1;
      let depth = 0;
      let inString = false;
      let escaped = false;

      for (let index = 0; index < trimmed.length; index++) {
        const char = trimmed[index];

        if (inString) {
          if (escaped) {
            escaped = false;
          } else if (char === '\\') {
            escaped = true;
          } else if (char === '"') {
            inString = false;
          }
          continue;
        }

        if (char === '"') {
          inString = true;
        } else if (char === '{') {
          if (depth === 0) start = index;
          depth++;
        } else if (char === '}') {
          depth--;
          if (depth === 0 && start >= 0) {
            const candidate = trimmed.slice(start, index + 1);
            try {
              const parsed = JSON.parse(candidate) as unknown;
              results.push(...extractElicitkitAskSets(parsed));
            } catch {
              // Ignore text fragments that are not complete JSON objects.
            }
            start = -1;
          }
        }
      }

      return results;
    }
  }

  if (!isRecord(value)) return [];

  if ('askSet' in value && value.askSet === null) {
    return [];
  }

  if (Array.isArray(value.asks)) {
    const meta = isRecord(value._meta)
        ? value._meta
        : null;
    const elicitkitMeta = meta && isRecord(meta.elicitkit)
        ? meta.elicitkit
        : null;

    return [{
        askSet: value,
        token:
          typeof elicitkitMeta?.token === 'string'
            ? elicitkitMeta.token
            : undefined,
        tier:
          typeof elicitkitMeta?.renderedTier === 'string'
            ? elicitkitMeta.renderedTier
            : undefined,
    }];
  }

  if (isRecord(value.askSet) && Array.isArray(value.askSet.asks)) {
    const structuredMeta = isRecord(value.structuredContent)
        ? value.structuredContent
        : null;

    return [{
        askSet: value.askSet,
        token:
          typeof structuredMeta?.token === 'string'
            ? structuredMeta.token
            : undefined,
        tier:
          typeof structuredMeta?.tier === 'string'
            ? structuredMeta.tier
            : undefined,
    }];
  }

  for (const nested of [
    value.results,
    value.artifact,
    value.structuredContent,
  ]) {
    const extracted = extractElicitkitAskSets(nested);
    if (extracted.length) return extracted;
  }

  if (typeof value.message === 'string' && isRecord(value.requestedSchema)) {
    const requestedSchema = value.requestedSchema;
    const properties = requestedSchema.properties;
    if (!isRecord(properties)) return [];

    const asks = Object.entries(properties).map(([name, rawProperty]) => {
        const property = isRecord(rawProperty) ? rawProperty : {};
        const type =
          property.type === 'boolean'
            ? 'ask_confirm'
            : property.type === 'number' || property.type === 'integer'
              ? 'ask_number'
              : property.enum
                ? 'ask_select'
                : 'ask_text';
        const required =
          Array.isArray(requestedSchema.required)
            ? requestedSchema.required.includes(name)
            : false;
        const spec =
          type === 'ask_confirm'
            ? {}
            : type === 'ask_number'
              ? { integer: property.type === 'integer' }
              : type === 'ask_select'
                ? {
                  options: Array.isArray(property.enum)
                    ? property.enum.map((id: unknown) => ({
                      id: String(id),
                      label: String(id),
                    }))
                    : [],
                }
                : {
                  multiline: property.format === undefined,
                  placeholder:
                    typeof property.description === 'string'
                      ? property.description
                      : undefined,
                };

        return {
          id: name,
          type,
          prompt:
            typeof property.title === 'string'
              ? property.title
              : typeof property.description === 'string'
                ? property.description
                : name,
          help:
            typeof property.description === 'string'
              ? property.description
              : undefined,
          required,
          spec,
        };
    });

    return [{
        askSet: {
          specVersion: '0.1.0',
          asks,
        },
    }];
  }

  return [];
}

/* ============================================================
   TOOL CALL HANDLING
============================================================ */

function addToolCall(
  value: unknown,
  toolCalls: ToolCall[],
) {
  if (!isRecord(value)) return;

  if (value.type === 'tool_call') {
    const name =
      typeof value.tool_name === 'string'
        ? value.tool_name
        : typeof value.name === 'string'
          ? value.name
          : 'Tool';

    const id =
      typeof value.id === 'string'
        ? value.id
        : typeof value.tool_call_id === 'string'
          ? value.tool_call_id
          : crypto.randomUUID();

    const callId =
      typeof value.tool_call_id === 'string'
        ? value.tool_call_id
        : id;

    const output = serializeToolOutput(value);

    const existing = toolCalls.find(
      (call) =>
        call.callId === callId ||
        (
          call.name === name &&
          call.status !== 'completed'
        ),
    );

    if (existing) {
      existing.name = name;

      if (!existing.arguments) {
        existing.arguments = serializeArguments(value.inputs);
      }

      if (output !== undefined) {
        existing.output = output;
      }

      existing.status = 'completed';
    } else {
      toolCalls.push({
        id,
        callId,
        name,
        arguments: serializeArguments(value.inputs),
        output,
        status: 'completed',
      });
    }

    return;
  }

  if (value.type === 'function_call_output') {
    const callId =
      typeof value.call_id === 'string'
        ? value.call_id
        : null;

    if (!callId) return;

    const output = serializeArguments(value.output);

    const existing = toolCalls.find(
      (call) => call.callId === callId,
    );

    if (existing) {
      existing.output = output;
      existing.status = 'completed';
    } else {
      toolCalls.push({
        id: callId,
        callId,
        name: 'Tool result',
        arguments: '',
        output,
        status: 'completed',
      });
    }

    return;
  }

  const supportedTypes = [
    'function_call',
    'custom_tool_call',
    'web_search_call',
    'file_search_call',
    'computer_call',
    'code_interpreter_call',
    'mcp_call',
  ];

  if (!supportedTypes.includes(String(value.type))) {
    return;
  }

  const id =
    typeof value.id === 'string'
      ? value.id
      : null;

  const callId =
    typeof value.call_id === 'string'
      ? value.call_id
      : id;

  if (!id || !callId) return;

  const name =
    typeof value.name === 'string'
      ? value.name
      : String(value.type)
        .replace(/_call$/, '')
        .split('_')
        .map(
          (part) =>
            part.charAt(0).toUpperCase() + part.slice(1),
        )
        .join(' ');

  const args = serializeArguments(
    value.arguments ??
    value.input ??
    value.action,
  );

  const existing = toolCalls.find(
    (call) =>
      call.id === id ||
      call.callId === callId,
  );

  if (existing) {
    existing.name = name;

    if (args) {
      existing.arguments = args;
    }

    if (existing.status !== 'completed') {
      existing.status = 'running';
    }
  } else {
    toolCalls.push({
      id,
      callId,
      name,
      arguments: args,
      status: 'running',
    });
  }
}

function updateToolCallFromDelta(
  value: unknown,
  toolCalls: ToolCall[],
) {
  if (!isRecord(value)) return;

  const index =
    typeof value.index === 'number'
      ? value.index
      : undefined;

  const functionDelta = isRecord(value.function)
    ? value.function
    : null;

  const customDelta = isRecord(value.custom)
    ? value.custom
    : null;

  const id =
    typeof value.id === 'string'
      ? value.id
      : null;

  let call = toolCalls.find(
    (candidate) =>
      (id &&
        (candidate.id === id ||
          candidate.callId === id)) ||
      (index !== undefined &&
        candidate.index === index),
  );

  if (!call) {
    const generatedId =
      id ?? `stream-tool-${index ?? toolCalls.length}`;

    call = {
      id: generatedId,
      callId: generatedId,
      index,
      name: '',
      arguments: '',
      status: 'running',
    };

    toolCalls.push(call);
  }

  if (id && call.id.startsWith('stream-tool-')) {
    call.id = id;
    call.callId = id;
  }

  const nameDelta =
    functionDelta?.name ??
    customDelta?.name ??
    value.name;

  if (typeof nameDelta === 'string') {
    call.name += nameDelta;
  }

  const argsDelta =
    functionDelta?.arguments ??
    customDelta?.input ??
    value.arguments ??
    value.input;

  if (typeof argsDelta === 'string') {
    if (argsDelta === '{}' && !call.arguments) {
      return;
    }

    call.arguments += argsDelta;
  } else if (argsDelta !== undefined) {
    call.arguments = serializeArguments(argsDelta);
  }
}

function updateToolCallsFromDelta(
  delta: unknown,
  toolCalls: ToolCall[],
) {
  if (!isRecord(delta)) return;

  if (Array.isArray(delta.tool_calls)) {
    delta.tool_calls.forEach((call) =>
      updateToolCallFromDelta(call, toolCalls),
    );
  }

  if (isRecord(delta.function_call)) {
    updateToolCallFromDelta(
      {
        ...delta.function_call,
        index: delta.function_call.index ?? 0,
      },
      toolCalls,
    );
  }

  if (isRecord(delta.tool_call)) {
    updateToolCallFromDelta(delta.tool_call, toolCalls);
  }
}

function finishToolCall(
  value: unknown,
  toolCalls: ToolCall[],
) {
  if (!isRecord(value)) return;

  addToolCall(value, toolCalls);

  const id =
    typeof value.id === 'string'
      ? value.id
      : null;

  const callId =
    typeof value.call_id === 'string'
      ? value.call_id
      : null;

  const call = toolCalls.find(
    (item) =>
      (id && item.id === id) ||
      (callId && item.callId === callId),
  );

  if (call && call.status !== 'completed') {
    call.status = 'requested';
  }
}

/* ============================================================
   SSE PARSER
============================================================ */

function handleEventData(
  frame: string,
  callback: (data: unknown) => void,
) {
  const lines = frame.split(/\r?\n/);

  const eventName = lines
    .find((line) => line.startsWith('event:'))
    ?.slice(6)
    .trim();

  const data = lines
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trimStart())
    .join('\n');

  if (!data || data === '[DONE]') {
    if (eventName) {
      callback({ type: eventName });
    }

    return;
  }

  try {
    const parsed: unknown = JSON.parse(data);

    // The SSE event name takes precedence for custom events.
    if (eventName && isRecord(parsed)) {
      callback({
        ...parsed,
        type: eventName,
      });
    } else {
      callback(parsed);
    }
  } catch (error) {
    console.error('Invalid SSE event:', error);
  }
}

/* ============================================================
   DYNAMIC FORM COMPONENT
============================================================ */

interface ElicitkitFormTabsProps {
  requests: HumanInput[];
  statuses: Record<string, 'pending' | 'submitted' | 'declined' | 'cancelled'>;
  isSending: boolean;
  onActiveRequest: (requestId: string) => void;
  onResolve: (
    requestId: string,
    action: 'decline' | 'cancel',
  ) => Promise<void>;
  onSubmit: (
    requestId: string,
    values: Record<string, FieldValue>,
  ) => Promise<void>;
}

function ElicitkitFormTabs({
  requests,
  statuses,
  isSending,
  onActiveRequest,
  onResolve,
  onSubmit,
}: ElicitkitFormTabsProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const activeRequest = requests[activeIndex] ?? requests[0];

  useEffect(() => {
    const latestIndex = requests.length - 1;
    setActiveIndex(latestIndex);
    onActiveRequest(requests[latestIndex].id);
  }, [requests.length, onActiveRequest, requests]);

  if (!activeRequest) return null;

  const status = statuses[activeRequest.id] ?? 'pending';
  const submitted =
    status === 'submitted' ||
    status === 'declined' ||
    status === 'cancelled';

  const selectRequest = (index: number) => {
    const nextIndex = Math.max(0, Math.min(index, requests.length - 1));
    setActiveIndex(nextIndex);
    onActiveRequest(requests[nextIndex].id);
  };

  return (
    <div>
      {requests.length > 1 && (
        <div className={styles.hitlTabs} role="tablist" aria-label="Elicitkit forms">
          {requests.map((request, index) => (
            <button
              key={request.id}
              type="button"
              role="tab"
              aria-selected={activeIndex === index}
              className={
                activeIndex === index
                  ? styles.hitlTabActive
                  : styles.hitlTab
              }
              onClick={() => selectRequest(index)}
            >
              {request.elicitkit?.specVersion
                ? `Spec ${request.elicitkit.specVersion}`
                : `Form ${index + 1}`}
            </button>
          ))}
        </div>
      )}

      <DynamicForm
        request={activeRequest}
        toolResponse={activeRequest.toolResponse}
        onResolve={onResolve}
        submitted={submitted}
        resolvedStatus={status}
        disabled={
          isSending ||
          status !== 'pending'
        }
        onSubmit={onSubmit}
      />
    </div>
  );
}

interface DynamicFormProps {
  request: HumanInput;
  disabled?: boolean;
  submitted?: boolean;
  resolvedStatus?: 'pending' | 'submitted' | 'declined' | 'cancelled';
  toolResponse?: string;
  onResolve?: (
    requestId: string,
    action: 'decline' | 'cancel',
  ) => Promise<void>;
  onSubmit: (
    requestId: string,
    values: Record<string, FieldValue>,
  ) => Promise<void>;
}

function DynamicForm({
  request,
  disabled = false,
  submitted = false,
  resolvedStatus,
  toolResponse,
  onResolve,
  onSubmit,
}: DynamicFormProps) {
  const [values, setValues] = useState<
    Record<string, FieldValue>
  >(() =>
    Object.fromEntries(
      (request.fields ?? []).map((field) => [
        field.name,
        field.defaultValue ??
        (field.type === 'checkbox' ? false : ''),
      ]),
    ),
  );

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fields = request.fields ?? [];
  const [activeFieldIndex, setActiveFieldIndex] = useState(0);

  const submittingRef = useRef(false);

  const updateValue = (
    name: string,
    value: FieldValue,
  ) => {
    setValues((current) => ({
      ...current,
      [name]: value,
    }));
  };

  const submit = async (
    submittedValues: Record<string, FieldValue>,
  ) => {
    if (
      disabled ||
      submitted ||
      submittingRef.current
    ) {
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setError(null);

    try {
      await onSubmit(request.id, submittedValues);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Submission failed.',
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const firstMissingIndex = fields.findIndex((field) =>
      field.required &&
      (
        values[field.name] === undefined ||
        values[field.name] === '' ||
        (
          field.type === 'select' &&
          values[field.name] === ''
        )
      ),
    );

    if (firstMissingIndex >= 0) {
      setActiveFieldIndex(firstMissingIndex);
      setError('Please complete all required questions.');
      return;
    }

    void submit(values);
  };

  const goToField = (index: number) => {
    if (isDisabled) return;
    setActiveFieldIndex(
      Math.max(0, Math.min(index, fields.length - 1)),
    );
  };

  const handleTabsKeyDown = (
    event: KeyboardEvent<HTMLDivElement>,
  ) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goToField(activeFieldIndex - 1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      goToField(activeFieldIndex + 1);
    }
  };

  const resolve = async (
    action: 'decline' | 'cancel',
  ) => {
    if (
      disabled ||
      submitted ||
      submittingRef.current ||
      !onResolve
    ) {
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setError(null);

    try {
      await onResolve(request.id, action);
    } catch (resolveError) {
      setError(
        resolveError instanceof Error
          ? resolveError.message
          : 'Response failed.',
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const isDisabled = disabled || submitted || submitting;

  return (
    <div className={styles.hitlCard}>
      <div className={styles.hitlHeader}>
        <span className={styles.hitlBadge}>
          Human Input Required
        </span>

        <h3>{request.title}</h3>

        {request.description && (
          <p>{request.description}</p>
        )}
      </div>

      {request.type === 'confirmation' ? (
        <div className={styles.hitlActions}>
          <button
            type="button"
            className={styles.hitlPrimaryButton}
            disabled={isDisabled}
            onClick={() => {
              void submit({ approved: true });
            }}
          >
            {request.submitLabel || 'Approve & Continue'}
          </button>

          <button
            type="button"
            className={styles.hitlSecondaryButton}
            disabled={isDisabled}
            onClick={() => {
              void submit({ approved: false });
            }}
          >
            Reject
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          {fields.map((field) => {
            const id = `${request.id}-${field.name}`;

            return (
              <div
                key={field.name}
                className={styles.hitlField}
              >
                {field.type === 'checkbox' ? (
                  <label
                    htmlFor={id}
                    className={styles.hitlCheckboxLabel}
                  >
                    <input
                      id={id}
                      type="checkbox"
                      required={field.required}
                      disabled={isDisabled}
                      checked={Boolean(values[field.name])}
                      onChange={(event) =>
                        updateValue(
                          field.name,
                          event.target.checked,
                        )
                      }
                    />

                    <span>{field.label}</span>
                  </label>
                ) : (
                  <>
                    <label htmlFor={id}>
                      {field.label}
                      {field.required && (
                        <span className={styles.hitlRequired}>
                          {' '}*
                        </span>
                      )}
                    </label>

                    {field.type === 'select' ? (
                      <select
                        id={id}
                        required={field.required}
                        disabled={isDisabled}
                        value={String(values[field.name] ?? '')}
                        onChange={(event) =>
                          updateValue(
                            field.name,
                            event.target.value,
                          )
                        }
                      >
                        <option value="">
                          Select an option
                        </option>

                        {field.options?.map((option) => (
                          <option
                            key={option.value}
                            value={option.value}
                          >
                            {option.label}
                          </option>
                        ))}
                      </select>
                    ) : field.type === 'textarea' ? (
                      <textarea
                        id={id}
                        rows={3}
                        required={field.required}
                        disabled={isDisabled}
                        placeholder={field.placeholder}
                        value={String(values[field.name] ?? '')}
                        onChange={(event) =>
                          updateValue(
                            field.name,
                            event.target.value,
                          )
                        }
                      />
                    ) : (
                      <input
                        id={id}
                        type={field.type}
                        required={field.required}
                        disabled={isDisabled}
                        placeholder={field.placeholder}
                        value={String(values[field.name] ?? '')}
                        onChange={(event) => {
                          const raw = event.target.value;

                          updateValue(
                            field.name,
                            field.type === 'number' && raw !== ''
                              ? Number(raw)
                              : raw,
                          );
                        }}
                      />
                    )}
                  </>
                )}
              </div>
            );
          })}

          <div className={styles.hitlActions}>
            <button
              type="submit"
              className={styles.hitlPrimaryButton}
              disabled={isDisabled}
            >
              {submitting
                ? 'Submitting...'
                : submitted
                  ? 'Submitted'
                  : request.submitLabel || 'Continue'}
            </button>
            <button
              type="button"
              className={styles.hitlSecondaryButton}
              disabled={isDisabled}
              onClick={() => {
                void resolve('decline');
              }}
            >
              Decline
            </button>
            <button
              type="button"
              className={styles.hitlSecondaryButton}
              disabled={isDisabled}
              onClick={() => {
                void resolve('cancel');
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {submitted && (
        <p className={styles.hitlSuccess} role="status">
          {resolvedStatus === 'declined'
            ? '✓ Response declined'
            : resolvedStatus === 'cancelled'
              ? '✓ Response cancelled'
              : '✓ Response submitted'}
        </p>
      )}

      {toolResponse && (
        <div className={styles.toolSection}>
          <span>Tool response</span>
          <pre>{toolResponse}</pre>
        </div>
      )}

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/* ============================================================
   MAIN CHAT COMPONENT
============================================================ */

const SmokeTestingChat = ({ onClose }: ChatProps) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const transcriptRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const previousResponseIdRef = useRef<string | null>(null);
  const pendingRequestIdRef = useRef<string | null>(null);
  const resolvedRequestIdsRef = useRef<Set<string>>(new Set());
  const knownRequestIdsRef = useRef<Set<string>>(new Set());
  const knownAskSetFingerprintsRef = useRef<Set<string>>(new Set());
  const sendingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const generationRef = useRef(0);

  /* ==========================================================
     SCROLL
  ========================================================== */

  useEffect(() => {
    transcriptRef.current?.scrollTo({
      top: transcriptRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [messages, isSending]);

  useEffect(() => {
    return () => {
      generationRef.current++;
      abortRef.current?.abort();
    };
  }, []);

  /* ==========================================================
     AGENT REQUEST
  ========================================================== */

  const sendToAgent = async (
    input: AgentRequest,
  ): Promise<void> => {
    if (sendingRef.current) {
      throw new Error('An agent request is already running.');
    }

    sendingRef.current = true;
    setIsSending(true);
    setError(null);

    const generation = generationRef.current;
    const controller = new AbortController();

    abortRef.current = controller;

    const assistantId = crypto.randomUUID();

    let assistantText = '';
    let responseId: string | null = null;
    let streamError: string | null = null;
    let receivedHumanInput = false;

    const toolCalls: ToolCall[] = [];

    const isCurrent = () =>
      generation === generationRef.current;

    const updateAssistant = () => {
      if (!isCurrent()) return;

      setMessages((current) =>
        current.map((message) =>
          message.id === assistantId
            ? {
              ...message,
              text: assistantText,
              toolCalls: toolCalls.map((call) => ({ ...call })),
            }
            : message,
        ),
      );

      for (const toolCall of toolCalls) {
        if (
            toolCall.name.toLowerCase() === 'elicitkit' ||
            toolCall.name.toLowerCase().includes('elicit') ||
            toolCall.arguments ||
            toolCall.output
        ) {
            const extracted =
              extractElicitkitAskSets(toolCall.arguments).length
                ? extractElicitkitAskSets(toolCall.arguments)
                : extractElicitkitAskSets(toolCall.output);

            for (const item of extracted) {
              const request = parseElicitkitAskSet(
                item.askSet,
                item.token,
                item.tier,
              );

              if (request) {
                request.toolResponse = toolCall.output;
                registerHumanInput(request);
              }
            }
        }
      }
    };

    const registerHumanInput = (request: HumanInput) => {
      if (!isCurrent()) return;
      if (request.elicitkit?.askSet == null) return;

      const specVersion = request.elicitkit?.specVersion ?? '';

      receivedHumanInput = true;
      pendingRequestIdRef.current = request.id;

      setMessages((current) => {
        const groupIndex = current.findLastIndex(
          (message) =>
            message.role === 'assistant' &&
            message.humanInputs !== undefined,
        );

        if (groupIndex >= 0) {
          return current.map((message, index) => {
            if (index !== groupIndex) return message;

            const existing = message.humanInputs ?? [];
            const sameVersionIndex = existing.findIndex(
              (item) =>
                (item.elicitkit?.specVersion ?? '') === specVersion,
            );

            let humanInputs: HumanInput[];
            let activeRequest = request;

            if (sameVersionIndex >= 0) {
              activeRequest = {
                ...request,
                id: existing[sameVersionIndex].id,
              };
              humanInputs = [...existing];
              humanInputs[sameVersionIndex] = activeRequest;
            } else {
              activeRequest = {
                ...request,
                id: `${request.id}#${existing.length + 1}`,
              };
              humanInputs = [...existing, activeRequest];
            }

            pendingRequestIdRef.current = activeRequest.id;

            return {
              ...message,
              humanInput: activeRequest,
              humanInputs,
              humanInputStatuses: {
                ...(message.humanInputStatuses ?? {}),
                [activeRequest.id]: 'pending',
              },
              humanInputStatus: 'pending',
            };
          });
        }

        pendingRequestIdRef.current = request.id;

        return [
          ...current,
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            text: '',
            humanInput: request,
            humanInputs: [request],
            humanInputStatuses: { [request.id]: 'pending' },
            humanInputStatus: 'pending',
          },
        ];
      });
    };

    const handleEvent = (eventData: unknown) => {
      if (!isRecord(eventData) || !isCurrent()) {
        return;
      }

      const eventType =
        typeof eventData.type === 'string'
          ? eventData.type
          : '';

      /* ------------------------------------------------------
         HUMAN INPUT EVENT
      ------------------------------------------------------ */

      if (eventType === 'agent.human_input.required') {
        const rawRequest = eventData.request ?? eventData;
        const elicitation =
          extractElicitkitAskSet(rawRequest);
        const request =
          parseHumanInput(rawRequest) ??
          (
            elicitation
              ? parseElicitkitAskSet(
                elicitation.askSet,
                elicitation.token,
                elicitation.tier,
              )
              : null
          );

        if (!request) {
          streamError = 'Invalid human input request.';
          return;
        }

        registerHumanInput(request);
        return;
      }

      if (
        eventType === 'elicitation/create' ||
        eventType === 'mcp.elicitation.create'
      ) {
        const rawRequest =
          isRecord(eventData.params)
            ? eventData.params
            : eventData.request ?? eventData;
        const elicitation =
          extractElicitkitAskSet(rawRequest);
        const request = elicitation
          ? parseElicitkitAskSet(
            elicitation.askSet,
            elicitation.token,
            elicitation.tier,
          )
          : null;

        if (!request) {
          streamError = 'Invalid Elicitkit request.';
          return;
        }

        registerHumanInput(request);
        return;
      }

      /* ------------------------------------------------------
         CHAT COMPLETIONS STREAM
      ------------------------------------------------------ */

      if (Array.isArray(eventData.choices)) {
        for (const choice of eventData.choices) {
          if (
            !isRecord(choice) ||
            !isRecord(choice.delta)
          ) {
            continue;
          }

          if (typeof choice.delta.content === 'string') {
            assistantText += choice.delta.content;
          }

          updateToolCallsFromDelta(
            choice.delta,
            toolCalls,
          );
        }

        updateAssistant();
        return;
      }

      /* ------------------------------------------------------
         LANGFLOW RESPONSE CHUNK
      ------------------------------------------------------ */

      if (eventData.object === 'response.chunk') {
        if (typeof eventData.id === 'string') {
          responseId = eventData.id;
        }

        if (isRecord(eventData.delta)) {
          if (
            typeof eventData.delta.content === 'string'
          ) {
            assistantText += eventData.delta.content;
          }

          updateToolCallsFromDelta(
            eventData.delta,
            toolCalls,
          );
        }

        updateAssistant();
        return;
      }

      /* ------------------------------------------------------
         RESPONSES API EVENTS
      ------------------------------------------------------ */

      if (
        eventType === 'response.created' ||
        eventType === 'response.in_progress' ||
        eventType === 'response.completed'
      ) {
        const responseData = isRecord(eventData.response)
          ? eventData.response
          : null;

        if (typeof responseData?.id === 'string') {
          responseId = responseData.id;
        }

        if (eventType === 'response.completed') {
          if (!assistantText && responseData) {
            assistantText = extractResponseText(responseData);
          }
        }
      }

      else if (
        eventType === 'response.output_text.delta' ||
        eventType === 'response.refusal.delta'
      ) {
        if (typeof eventData.delta === 'string') {
          assistantText += eventData.delta;
        }
      }

      else if (eventType === 'response.output_item.added') {
        addToolCall(eventData.item, toolCalls);
      }

      else if (
        (
          eventType === 'response.function_call_arguments.delta' ||
          eventType === 'response.custom_tool_call_input.delta'
        ) &&
        typeof eventData.item_id === 'string' &&
        typeof eventData.delta === 'string'
      ) {
        const call = toolCalls.find(
          (item) => item.id === eventData.item_id,
        );

        if (call) {
          call.arguments += eventData.delta;
        }
      }

      else if (
        (
          eventType === 'response.function_call_arguments.done' ||
          eventType === 'response.custom_tool_call_input.done'
        ) &&
        typeof eventData.item_id === 'string'
      ) {
        const call = toolCalls.find(
          (item) => item.id === eventData.item_id,
        );

        if (call) {
          call.arguments = serializeArguments(
            eventData.arguments ?? eventData.input,
          );
        }
      }

      else if (eventType === 'response.output_item.done') {
        finishToolCall(eventData.item, toolCalls);
      }

      else if (
        eventType === 'response.failed' ||
        eventType === 'error'
      ) {
        streamError =
          getResponseError(
            isRecord(eventData.response)
              ? eventData.response
              : eventData,
          ) || 'The agent request failed.';
      }

      updateAssistant();
    };

    try {
    //   if (!LANGFLOW_ENDPOINT) {
    //     throw new Error(
    //       'NEXT_PUBLIC_LANGFLOW_ENDPOINT is not configured.',
    //     );
    //   }

      const requestInput =
        input.type === 'message'
          ? input.text ?? ''
          : JSON.stringify({
            type: 'human_input_response',
            requestId: input.requestId,
            values: input.values ?? {},
            ...(input.elicitkit
              ? { elicitkit: input.elicitkit }
              : {}),
          });

      const response = await fetch(
        `${process.env.NEXT_PUBLIC_LANGFLOW_ENDPOINT}/api/v1/responses`,
        {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
            'x-api-key': process.env.NEXT_PUBLIC_LANGFLOW_API_KEY || '',
          },
          body: JSON.stringify({
            model: process.env.NEXT_PUBLIC_LANGFLOW_SMOKE_TESTING_FLOW_ID || 'ceb866af-a97d-4fe9-befc-c89f2a82d029',//LANGFLOW_FLOW_ID,
            input: requestInput,
            stream: true,
            ...(previousResponseIdRef.current
              ? {
                previous_response_id:
                  previousResponseIdRef.current,
              }
              : {}),
            include: ['tool_call.results'],
          }),
        },
      );

      if (!response.ok) {
        const errorBody: unknown = await response
          .json()
          .catch(() => null);

        throw new Error(
          getResponseError(errorBody) ||
          `Langflow returned HTTP ${response.status}.`,
        );
      }

      if (!response.body) {
        throw new Error('No readable response stream.');
      }

      if (!isCurrent()) return;

      setMessages((current) => [
        ...current,
        {
          id: assistantId,
          role: 'assistant',
          text: '',
          toolCalls: [],
        },
      ]);

      /* ------------------------------------------------------
         READ STREAM
      ------------------------------------------------------ */

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();

        if (!isCurrent()) {
          await reader.cancel();
          return;
        }

        buffer += decoder.decode(value, {
          stream: !done,
        });

        let boundary = buffer.search(/\r?\n\r?\n/);

        while (boundary !== -1) {
          const separator = buffer
            .slice(boundary)
            .match(/^\r?\n\r?\n/)?.[0];

          if (!separator) break;

          const frame = buffer.slice(0, boundary);

          handleEventData(frame, handleEvent);

          buffer = buffer.slice(
            boundary + separator.length,
          );

          boundary = buffer.search(/\r?\n\r?\n/);
        }

        if (done) {
          if (buffer.trim()) {
            handleEventData(buffer, handleEvent);
          }

          break;
        }
      }

      if (streamError) {
        throw new Error(streamError);
      }

      if (responseId) {
        previousResponseIdRef.current = responseId;
      }

      if (
        !assistantText.trim() &&
        toolCalls.length === 0 &&
        !receivedHumanInput
      ) {
        throw new Error('The agent returned an empty response.');
      }

      if (
        !assistantText.trim() &&
        toolCalls.length === 0
      ) {
        setMessages((current) =>
          current.filter(
            (message) => message.id !== assistantId,
          ),
        );
      }
    } catch (sendError) {
      if (!isCurrent()) return;

      if (
        !assistantText &&
        toolCalls.length === 0
      ) {
        setMessages((current) =>
          current.filter(
            (message) => message.id !== assistantId,
          ),
        );
      }

      const message =
        sendError instanceof Error
          ? sendError.message
          : 'Unable to contact the agent.';

      if (!controller.signal.aborted) {
        setError(message);
      }

      throw sendError;
    } finally {
      if (isCurrent()) {
        sendingRef.current = false;
        setIsSending(false);
        abortRef.current = null;
      }
    }
  };

  /* ==========================================================
     NORMAL MESSAGE
  ========================================================== */

  const sendMessage = async (
    event: FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();

    const text = draft.trim();

    if (
      !text ||
      sendingRef.current ||
      pendingRequestIdRef.current
    ) {
      return;
    }

    setDraft('');
    setError(null);

    setMessages((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        role: 'user',
        text,
      },
    ]);

    try {
      await sendToAgent({
        type: 'message',
        text,
      });
    } catch {
      // Error is already displayed.
    }
  };

  /* ==========================================================
     HUMAN INPUT SUBMISSION
  ========================================================== */

  const handleHumanInputSubmit = async (
    requestId: string,
    values: Record<string, FieldValue>,
    action: 'accept' | 'decline' | 'cancel' = 'accept',
  ) => {
    if (values.approved === false && action === 'accept') {
      action = 'decline';
    }
    if (sendingRef.current) {
      throw new Error('The agent is still processing.');
    }

    if (resolvedRequestIdsRef.current.has(requestId)) {
      throw new Error('This input request is no longer active.');
    }

    /*
      Clear the current pending request before sending.

      The next agent response may immediately contain
      another human input request.
    */

    pendingRequestIdRef.current = null;
    resolvedRequestIdsRef.current.add(requestId);

    try {
      const submittedMessage = messages.find(
        (message) =>
          message.humanInput?.id === requestId ||
          message.humanInputs?.some((request) => request.id === requestId),
      );
      const elicitkit =
        submittedMessage?.humanInputs?.find(
          (request) => request.id === requestId,
        )?.elicitkit ??
        submittedMessage?.humanInput?.elicitkit;
      const elicitkitAnswers = elicitkit?.askSet &&
        isRecord(elicitkit.askSet) &&
        Array.isArray(elicitkit.askSet.asks)
        ? elicitkit.askSet.asks
          .filter(
            (ask): ask is Record<string, unknown> =>
              isRecord(ask),
          )
          .map((ask) => ({
            id: ask.id,
            type: ask.type,
            status: action === 'accept' ? 'answered' : 'declined',
            value: action === 'accept'
              ? values[String(ask.id)]
              : undefined,
          }))
        : undefined;

      await sendToAgent({
        type: 'human_input_response',
        requestId,
        values,
        ...(elicitkit
          ? {
            elicitkit: {
              action,
              askSet: elicitkit.askSet,
              token: elicitkit.token,
              tier: elicitkit.tier,
              answers: elicitkitAnswers,
            },
          }
          : {}),
      });

      setMessages((current) =>
        current.map((message) => {
          if (
            message.humanInput?.id !== requestId &&
            !message.humanInputs?.some(
              (request) => request.id === requestId,
            )
          ) {
            return message;
          }

          const nextStatus =
            action === 'decline'
              ? 'declined'
              : action === 'cancel'
                ? 'cancelled'
                : 'submitted';

          return {
            ...message,
            humanInputStatus:
              message.humanInput?.id === requestId
                ? nextStatus
                : message.humanInputStatus,
            humanInputStatuses: {
              ...(message.humanInputStatuses ?? {}),
              [requestId]: nextStatus,
            },
          };
        }),
      );

      const nextRequest =
        submittedMessage?.humanInputs?.find(
          (request) =>
            request.id !== requestId &&
            !resolvedRequestIdsRef.current.has(request.id),
        );
      pendingRequestIdRef.current = nextRequest?.id ?? null;

      const summary =
        action === 'decline'
          ? 'Declined'
          : action === 'cancel'
            ? 'Cancelled'
            : typeof values.approved === 'boolean'
          ? values.approved
            ? 'Approved'
            : 'Rejected'
          : 'Form submitted';

      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: 'user',
          text: summary,
        },
      ]);
    } catch (submitError) {
      /*
        Restore the previous request only if the agent
        did not create a new pending request.
      */

      resolvedRequestIdsRef.current.delete(requestId);

      if (!pendingRequestIdRef.current) {
        pendingRequestIdRef.current = requestId;
      }

      throw submitError;
    }
  };

  const handleHumanInputResolve = async (
    requestId: string,
    action: 'decline' | 'cancel',
  ) => {
    await handleHumanInputSubmit(requestId, {}, action);
  };

  /* ==========================================================
     KEYBOARD
  ========================================================== */

  const handleKeyDown = (
    event: KeyboardEvent<HTMLTextAreaElement>,
  ) => {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };

  /* ==========================================================
     NEW CHAT
  ========================================================== */

  const startNewChat = () => {
    if (sendingRef.current) return;

    generationRef.current++;
    abortRef.current?.abort();

    previousResponseIdRef.current = null;
    pendingRequestIdRef.current = null;
    resolvedRequestIdsRef.current.clear();
    knownRequestIdsRef.current.clear();
    knownAskSetFingerprintsRef.current.clear();

    setMessages([]);
    setDraft('');
    setError(null);
  };

  const hasPendingInput = messages.some(
    (message) =>
      message.humanInputStatus === 'pending' ||
      Object.values(message.humanInputStatuses ?? {}).includes('pending'),
  );

  /* ==========================================================
     RENDER
  ========================================================== */

  return (
    <aside className={styles.chat} aria-label="Chat">
      {/* HEADER */}

      <header className={styles.header}>
        <p className={styles.title}>
          AI Smoke Testing Agent
        </p>

        <div className={styles.headerActions}>
          <button
            className={styles.iconButton}
            type="button"
            aria-label="New chat"
            title="New chat"
            onClick={startNewChat}
            disabled={isSending || messages.length === 0}
          >
            <VscAdd />
          </button>

          {onClose && (
            <button
              className={`${styles.iconButton} ${styles.mobileCloseButton}`}
              type="button"
              aria-label="Close chat"
              title="Close chat"
              onClick={onClose}
            >
              <VscClose />
            </button>
          )}
        </div>
      </header>

      {/* TRANSCRIPT */}

      <div
        className={styles.transcript}
        ref={transcriptRef}
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div className={styles.welcome}>
            <span className={styles.sparkle}>
              <VscSparkle />
            </span>

            <h2>What would you like to test?</h2>

            <p>
              Describe a feature or workflow.
              I&apos;ll help you create a smoke test.
            </p>

            <div
              className={styles.suggestions}
              aria-label="Suggested prompts"
            >
              {suggestedPrompts.map((prompt) => (
                <button
                  className={styles.suggestion}
                  key={prompt}
                  type="button"
                  onClick={() => {
                    setDraft(prompt);
                    textareaRef.current?.focus();
                  }}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className={styles.messages}>
            {messages.map((message) => (
              <article
                key={message.id}
                className={`${styles.message} ${message.role === 'user'
                    ? styles.userMessage
                    : styles.assistantMessage
                  }`}
              >
                {message.role === 'assistant' && (
                  <span
                    className={styles.messageIcon}
                    aria-hidden="true"
                  >
                    <VscSparkle />
                  </span>
                )}

                <div className={styles.assistantContent}>
                  {/* TOOL CALLS */}

                  {message.toolCalls?.map((toolCall) => (
                    <details
                      className={styles.toolCall}
                      key={toolCall.id}
                      open={toolCall.status === 'running'}
                    >
                      <summary>
                        <span>
                          {toolCall.name || 'Tool'}
                        </span>

                        <span
                          className={
                            toolCall.status === 'running'
                              ? styles.toolRunning
                              : styles.toolCompleted
                          }
                        >
                          {toolCall.status === 'running'
                            ? 'Preparing'
                            : toolCall.status === 'requested'
                              ? 'Requested'
                              : 'Complete'}
                        </span>
                      </summary>

                      {toolCall.arguments && (
                        <div className={styles.toolSection}>
                          <span>Arguments</span>

                          {toolCall.arguments === '{}' ? (
                            <p>No arguments required.</p>
                          ) : (
                            <pre>{toolCall.arguments}</pre>
                          )}
                        </div>
                      )}

                      {toolCall.output !== undefined && (
                        <div className={styles.toolSection}>
                          <span>Output</span>
                          <pre>{toolCall.output}</pre>
                        </div>
                      )}
                    </details>
                  ))}

                  {/* MARKDOWN MESSAGE */}

                  {message.text && (
                    <MarkdownMessage content={message.text} />
                  )}

                  {/* DYNAMIC HUMAN INPUT */}

                  {message.humanInputs && message.humanInputs.length > 0 ? (
                    <ElicitkitFormTabs
                      requests={message.humanInputs}
                      statuses={message.humanInputStatuses ?? {}}
                      isSending={isSending}
                      onActiveRequest={(requestId) => {
                        if (!resolvedRequestIdsRef.current.has(requestId)) {
                          pendingRequestIdRef.current = requestId;
                        }
                      }}
                      onResolve={handleHumanInputResolve}
                      onSubmit={handleHumanInputSubmit}
                    />
                  ) : message.humanInput ? (
                    <DynamicForm
                      request={message.humanInput}
                      toolResponse={message.humanInput.toolResponse}
                      onResolve={handleHumanInputResolve}
                      submitted={
                        message.humanInputStatus ===
                        'submitted'
                        ||
                        message.humanInputStatus ===
                        'declined'
                        ||
                        message.humanInputStatus ===
                        'cancelled'
                      }
                      resolvedStatus={message.humanInputStatus}
                      disabled={
                        isSending ||
                        message.humanInputStatus !== 'pending'
                      }
                      onSubmit={handleHumanInputSubmit}
                    />
                  ) : null}
                </div>
              </article>
            ))}

            {/* THINKING */}

            {isSending && (
              <p className={styles.thinking} role="status">
                <VscSparkle aria-hidden="true" />

                <span>Thinking</span>

                <span
                  className={styles.thinkingDots}
                  aria-hidden="true"
                >
                  <span />
                  <span />
                  <span />
                </span>
              </p>
            )}
          </div>
        )}

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>

      {/* COMPOSER */}

      <form
        className={styles.composer}
        onSubmit={sendMessage}
      >
        <textarea
          ref={textareaRef}
          aria-label="Ask a question"
          placeholder={
            hasPendingInput
              ? 'Complete the form above to continue...'
              : 'Describe what you want to test...'
          }
          rows={3}
          value={draft}
          onChange={(event) =>
            setDraft(event.target.value)
          }
          onKeyDown={handleKeyDown}
          disabled={isSending || hasPendingInput}
        />

        <div className={styles.composerFooter}>
          <span className={styles.modelLabel}>
            Langflow
          </span>

          <button
            className={styles.sendButton}
            type="submit"
            aria-label="Send message"
            title="Send message"
            disabled={
              !draft.trim() ||
              isSending ||
              hasPendingInput
            }
          >
            <VscSend />
          </button>
        </div>
      </form>

      <p className={styles.disclaimer}>
        AI-generated tests should be reviewed before execution.
      </p>
    </aside>
  );
};

export default SmokeTestingChat;