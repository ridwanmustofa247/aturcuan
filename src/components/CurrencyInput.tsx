'use client';

import { formatInputCurrency, parseInputCurrency } from '@/lib/utils';

type CurrencyInputProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'onChange'
> & {
  value: string;
  onValueChange: (rawDigits: string) => void;
};

export default function CurrencyInput({
  value,
  onValueChange,
  className = 'form-input',
  ...props
}: CurrencyInputProps) {
  return (
    <input
      {...props}
      type="text"
      inputMode="numeric"
      className={className}
      value={formatInputCurrency(value)}
      onChange={(e) => onValueChange(parseInputCurrency(e.target.value))}
    />
  );
}
