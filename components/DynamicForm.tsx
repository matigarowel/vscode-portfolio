'use client';

import { useState, type FormEvent } from 'react';
import type { HumanInputRequest } from '@/types/chat';

interface DynamicFormProps {
  request: HumanInputRequest;

  disabled?: boolean;
  submitted?: boolean;
  toolResponse?: unknown;

  onSubmit: (
    requestId: string,
    values: Record<string, string | number | boolean>
  ) => void | Promise<void>;
}

export default function DynamicForm({
  request,
  disabled = false,
  submitted: submittedProp = false,
  toolResponse,
  onSubmit
}: DynamicFormProps) {

  const [values, setValues] = useState<
    Record<string, string | number | boolean>
  >(() =>
    Object.fromEntries(
      (request.fields ?? []).map(field => [
        field.name,
        field.defaultValue ??
          (field.type === 'checkbox' ? false : '')
      ])
    )
  );

  const [submitted, setSubmitted] = useState(submittedProp);
  const fields = request.fields ?? [];
  const [activeFieldIndex, setActiveFieldIndex] = useState(0);

  const updateValue = (
    name: string,
    value: string | number | boolean
  ) => {
    setValues(current => ({
      ...current,
      [name]: value
    }));
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();

    if (submitted || disabled) return;

    setSubmitted(true);

    void onSubmit(request.id, values);
  };

  const goToField = (index: number) => {
    setActiveFieldIndex(Math.max(0, Math.min(index, fields.length - 1)));
  };

  return (
    <form onSubmit={handleSubmit} className="hitl-form">

      <h3>{request.title}</h3>

      {request.description && (
        <p>{request.description}</p>
      )}

      {fields.length > 1 && (
        <div className="hitl-tabs" role="tablist" aria-label="Questions">
          {fields.map((field, index) => (
            <button
              key={field.name}
              type="button"
              role="tab"
              aria-selected={activeFieldIndex === index}
              className={activeFieldIndex === index ? 'hitl-tab-active' : 'hitl-tab'}
              onClick={() => goToField(index)}
            >
              {index + 1}. {field.label}
            </button>
          ))}
        </div>
      )}

      {fields.length > 0 && (() => {
        const field = fields[activeFieldIndex] ?? fields[0];
        return (
        <div key={field.name} className="hitl-field" role="tabpanel">

          <label htmlFor={`${request.id}-${field.name}`}>
            {field.label}
          </label>

          {field.type === 'select' ? (

            <select
              id={`${request.id}-${field.name}`}
              required={field.required}
              disabled={submitted || disabled}
              value={String(values[field.name] ?? '')}
              onChange={e =>
                updateValue(field.name, e.target.value)
              }
            >
              <option value="">Select an option</option>

              {field.options?.map(option => (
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
              id={`${request.id}-${field.name}`}
              required={field.required}
              disabled={submitted || disabled}
              placeholder={field.placeholder}
              value={String(values[field.name] ?? '')}
              onChange={e =>
                updateValue(field.name, e.target.value)
              }
            />

          ) : field.type === 'checkbox' ? (

            <input
              id={`${request.id}-${field.name}`}
              type="checkbox"
              disabled={submitted || disabled}
              checked={Boolean(values[field.name])}
              onChange={e =>
                updateValue(field.name, e.target.checked)
              }
            />

          ) : (

            <input
              id={`${request.id}-${field.name}`}
              type={field.type}
              required={field.required}
              disabled={submitted || disabled}
              placeholder={field.placeholder}
              value={String(values[field.name] ?? '')}
              onChange={e =>
                updateValue(
                  field.name,
                  field.type === 'number' && e.target.value !== ''
                    ? Number(e.target.value)
                    : e.target.value
                )
              }
            />

          )}

        </div>
        );
      })()}

      {fields.length > 1 && (
        <div className="hitl-step-navigation">
          <button
            type="button"
            disabled={submitted || disabled || activeFieldIndex === 0}
            onClick={() => goToField(activeFieldIndex - 1)}
          >
            ← Previous
          </button>
          <span>Question {activeFieldIndex + 1} of {fields.length}</span>
          <button
            type="button"
            disabled={submitted || disabled || activeFieldIndex === fields.length - 1}
            onClick={() => goToField(activeFieldIndex + 1)}
          >
            Next →
          </button>
        </div>
      )}

      <button
        type="submit"
        disabled={submitted || disabled}
      >
        {submitted
          ? 'Submitted'
          : request.submitLabel ?? 'Submit'}
      </button>

      {toolResponse !== undefined && (
        <div className="hitl-tool-response">
          <strong>Tool response</strong>
          <pre>
            {typeof toolResponse === 'string'
              ? toolResponse
              : JSON.stringify(toolResponse, null, 2)}
          </pre>
        </div>
      )}

    </form>
  );
}