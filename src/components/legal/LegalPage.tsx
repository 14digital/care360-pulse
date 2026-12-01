import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Company details shown on the public legal pages (privacy policy, terms).
 *
 * ⚠️ Fill in every value marked TO CONFIRM before relying on these pages — Meta
 * requires a correct privacy policy URL for the WhatsApp app, and the UK GDPR
 * requires the data controller's real identity and contact details.
 */
export const LEGAL = {
  brand: "Assisted Lives",
  product: "Assisted Pulse",
  website: "https://assistedpulse.app",
  legalName: "[Registered company name — TO CONFIRM]",
  companyNumber: "[Companies House number — TO CONFIRM]",
  registeredAddress: "[Registered office address — TO CONFIRM]",
  icoNumber: "[ICO registration number — TO CONFIRM]",
  privacyEmail: "[Privacy contact email — TO CONFIRM]",
  phone: "[Contact phone number — TO CONFIRM]",
  effectiveDate: "1 December 2026",
};

export function isPlaceholder(value: string) {
  return value.includes("TO CONFIRM");
}

/** Renders a company detail, visibly flagged while it is still a placeholder. */
export function Detail({ value }: { value: string }) {
  return isPlaceholder(value) ? (
    <span className="legal-todo">{value}</span>
  ) : (
    <>{value}</>
  );
}

export function LegalPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="legal">
      <header className="legal-hero">
        <div className="legal-hero-inner">
          <img src="/logo-sidebar.png" alt={LEGAL.brand} style={{ height: 42, width: "auto" }} />
          <h1>{title}</h1>
          <p className="legal-intro">{intro}</p>
          <p className="legal-meta">
            Effective {LEGAL.effectiveDate} · Last updated {LEGAL.effectiveDate}
          </p>
        </div>
      </header>

      <main className="legal-body">
        {children}
        <footer className="legal-footer">
          <Link href="/privacy-policy">Privacy Policy</Link>
          <span aria-hidden>·</span>
          <Link href="/terms">Terms of Service</Link>
          <span aria-hidden>·</span>
          <span>
            © {new Date().getFullYear()} {LEGAL.brand}
          </span>
        </footer>
      </main>
    </div>
  );
}

export function Section({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="legal-section">
      <h2>
        <span className="legal-num">{n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}
