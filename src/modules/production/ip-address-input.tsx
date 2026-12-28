"use client";

import { Input } from "@/components/ui/input";
import { latinDigits } from "@/lib/date";
import { useId, useRef } from "react";

const octetPattern = "(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])";
const validOctet = new RegExp(`^${octetPattern}$`);

export function IpAddressInput({ label, value, onChange, legacyIpv6 }: {
  label: string;
  legacyIpv6: boolean;
  value: string;
  onChange: (value: string) => void;
}) {
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const errorId = useId();
  function advance(index: number) {
    const next = inputs.current[index + 1];
    next?.focus();
    next?.select();
  }
  // Keep previously stored IPv6 addresses editable.
  if (legacyIpv6) return <label className="grid w-full min-w-0 gap-1.5">
    {label}
    <Input dir="ltr" maxLength={45} value={value} onChange={event => onChange(event.target.value)}/>
  </label>;

  const octets = value.split(".");
  const segments = Array.from({ length: 4 }, (_, index) => octets[index] ?? "");
  const started = segments.some(Boolean);
  const invalid = segments.map(segment => !!segment && !validOctet.test(segment));
  return <fieldset className="m-0 w-full min-w-0 rounded-lg border border-border bg-muted/30 px-2.5 pb-2">
    <legend className="mb-0.5 px-1 text-xs font-semibold">{label}</legend>
    <div dir="ltr" className="flex items-center justify-center gap-1" onPaste={event => {
      const pasted = latinDigits(event.clipboardData.getData("text").trim());
      if (new RegExp(`^${octetPattern}(\\.${octetPattern}){3}$`).test(pasted)) {
        event.preventDefault();
        onChange(pasted);
      }
    }}>
      {segments.map((segment, index) => <div key={index} className="flex items-center gap-1">
        {index > 0 && <span aria-hidden="true">.</span>}
        <Input aria-label={`${label}، بخش ${index + 1}`} title="عدد ۰ تا ۲۵۵"
          className="h-8 min-h-8 w-9 rounded-md px-0 text-center text-xs tabular-nums" inputMode="numeric" autoComplete="off"
          ref={node => { inputs.current[index] = node; }}
          aria-invalid={invalid[index]} aria-describedby={invalid[index] ? errorId : undefined}
          pattern={octetPattern} required={started} maxLength={3} value={segment}
          onKeyDown={event => {
            if (event.key === "." && validOctet.test(segment)) {
              event.preventDefault();
              advance(index);
            }
          }}
          onChange={event => {
            const text = latinDigits(event.target.value);
            if (text.includes(".")) return;
            const next = segments.map((part, position) => position === index ? text : part);
            onChange(next.some(Boolean) ? next.join(".") : "");
            if (text.length === 3 && validOctet.test(text)) advance(index);
          }}
        />
      </div>)}
    </div>
    {invalid.some(Boolean) && <p id={errorId} role="alert" className="mt-1 text-xs text-danger">در بخش مشخص‌شده عددی از ۰ تا ۲۵۵، بدون صفر اضافه در ابتدا، وارد کنید.</p>}
  </fieldset>;
}
