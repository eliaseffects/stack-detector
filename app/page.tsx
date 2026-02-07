import DetectorClient from "@/app/components/DetectorClient";

export default function HomePage() {
  return (
    <main className="page-shell">
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
        <section className="mb-8 space-y-4 text-center">
          <a
            className="inline-flex rounded-full border border-black/10 bg-white/70 px-3 py-1 font-mono text-xs uppercase tracking-wider text-ink/70 transition hover:bg-white"
            href="https://realityshifting.tech"
            rel="noreferrer"
            target="_blank"
          >
            Reality Shifting Tech
          </a>
          <h1 className="text-balance text-4xl font-extrabold leading-tight text-ink sm:text-5xl">
            Reveal Any Website&apos;s Stack in Seconds
          </h1>
          <p className="mx-auto max-w-2xl text-base text-ink/75 sm:text-lg">
            Paste a URL and get a visual breakdown of frameworks, hosting, analytics,
            CMS, and tooling signatures. No extension. No signup.
          </p>
        </section>

        <DetectorClient />

        <footer className="mt-10 text-center text-xs text-ink/55">
          Built by{" "}
          <a
            className="font-semibold text-ink/70 underline decoration-ink/20 underline-offset-4 transition hover:text-ink"
            href="https://realityshifting.tech"
            rel="noreferrer"
            target="_blank"
          >
            Reality Shifting Tech
          </a>
        </footer>
      </div>
    </main>
  );
}
