"use client";

import { FormEvent, useState } from "react";

type SearchBarProps = {
  defaultValue?: string;
  disabled?: boolean;
  onSubmitUrl: (url: string) => Promise<void>;
};

export default function SearchBar({
  defaultValue = "",
  disabled = false,
  onSubmitUrl
}: SearchBarProps) {
  const [value, setValue] = useState(defaultValue);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) {
      return;
    }
    await onSubmitUrl(trimmed);
  }

  return (
    <form className="glass-card flex flex-col gap-4 p-4 sm:flex-row" onSubmit={handleSubmit}>
      <input
        className="w-full rounded-2xl border border-black/10 bg-white px-4 py-3 text-sm text-ink outline-none transition focus:border-accent focus:ring-4 focus:ring-accent/20"
        disabled={disabled}
        inputMode="url"
        placeholder="example.com"
        required
        type="text"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <button
        className="rounded-2xl bg-ink px-5 py-3 font-semibold text-white transition hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-50"
        disabled={disabled}
        type="submit"
      >
        {disabled ? "Scanning..." : "Reveal Stack"}
      </button>
    </form>
  );
}
