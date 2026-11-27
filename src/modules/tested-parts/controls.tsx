"use client";
import { useId, type ReactNode } from "react";
export function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="grid gap-2 text-sm"><span>{label}</span>{children}</label>; }
export function Select({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: ReactNode }) { const id = useId(); return <div className="grid gap-2 text-sm"><label htmlFor={id}>{label}</label><select id={id} className="min-h-11 w-full rounded-xl border border-border bg-card px-3" value={value} onChange={e => onChange(e.target.value)}>{children}</select></div>; }
