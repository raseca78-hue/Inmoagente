import { useId } from 'react';
import { TextField } from './Fields';
import type { FeesMode } from '../lib/fees';

export function FeesInput({
  label, mode, value, onMode, onValue, error, allowNone = false,
}: {
  label: string;
  mode: FeesMode;
  value: string;
  onMode: (m: FeesMode) => void;
  onValue: (v: string) => void;
  error?: string;
  allowNone?: boolean;
}) {
  const name = useId();
  const options: [FeesMode, string][] = [['porcentaje', 'Porcentaje'], ['fijo', 'Importe fijo'], ...(allowNone ? [['ninguno', 'No paga'] as [FeesMode, string]] : [])];
  return (
    <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="label" style={{ marginBottom: 6 }}>{label}</legend>
      <div className="seg">
        {options.map(([m, text]) => (
          <label key={m}>
            <input type="radio" name={name} checked={mode === m} onChange={() => onMode(m)} />
            {text}
          </label>
        ))}
      </div>
      {mode !== 'ninguno' && (
        <TextField
          label={mode === 'porcentaje' ? 'Porcentaje (%) + IVA' : 'Importe (€) + IVA'}
          value={value}
          onChange={onValue}
          error={error}
          inputMode="decimal"
        />
      )}
    </fieldset>
  );
}
