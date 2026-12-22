export interface ToolCall {
  id: string;
  callId: string;
  index?: number;
  name: string;
  arguments: string;
  output?: string;
  status: 'running' | 'requested' | 'completed';
}

export type FormFieldType =
  | 'text'
  | 'password'
  | 'url'
  | 'number'
  | 'textarea'
  | 'select'
  | 'checkbox';

export interface FormField {
  name: string;
  label: string;
  type: FormFieldType;

  placeholder?: string;
  required?: boolean;

  options?: {
    label: string;
    value: string;
  }[];

  defaultValue?: string | number | boolean;
}

export interface HumanInputRequest {
  id: string;

  type: 'form' | 'confirmation';

  title: string;
  description?: string;

  fields?: FormField[];

  submitLabel?: string;

  elicitkit?: {
    specVersion?: string;
    askSet?: unknown;
    token?: string;
    tier?: string;
  };
}

export interface Message {
  id: string;

  role: 'user' | 'assistant';

  text: string;

  humanInput?: HumanInputRequest;

  toolCalls?: ToolCall[];
}