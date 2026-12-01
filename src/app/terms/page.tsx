import type { Metadata } from "next";
import Link from "next/link";
import { Detail, LEGAL, LegalPage, Section } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: `Terms of Service — ${LEGAL.brand}`,
  description: `The terms that apply when you use ${LEGAL.brand}'s WhatsApp service to ask about or apply for a care job.`,
};

export default function TermsOfServicePage() {
  return (
    <LegalPage
      title="Terms of Service"
      intro={
        <>
          The terms that apply when you use {LEGAL.brand}&apos;s WhatsApp service to ask about or apply for a care
          job.
        </>
      }
    >
      <Section n={1} title="About these terms">
        <p>
          These terms apply when you message {LEGAL.brand} on WhatsApp, including when you apply for a job through
          our automated assistant. By using the service you agree to them. If you do not agree, please do not use
          the service and contact us another way.
        </p>
      </Section>

      <Section n={2} title="Who we are">
        <p>
          {LEGAL.brand} is a UK home care provider, operated by <Detail value={LEGAL.legalName} /> (company number{" "}
          <Detail value={LEGAL.companyNumber} />
          ), registered office <Detail value={LEGAL.registeredAddress} />.
        </p>
      </Section>

      <Section n={3} title="What the service does">
        <p>
          Our WhatsApp service lets you ask about vacancies and apply for care roles. An AI assistant asks the
          questions needed for your application, records your answers and passes your completed application to our
          recruitment team. You can ask to speak to a person at any time.
        </p>
      </Section>

      <Section n={4} title="Your application">
        <ul>
          <li>You must be at least 18 years old to apply.</li>
          <li>
            The information you give must be true, accurate and your own. Giving false information, including about
            your right to work or criminal record, may lead to your application being withdrawn or any job offer
            being cancelled.
          </li>
          <li>
            Applying does not guarantee an interview or a job. All decisions are made by our recruitment team, not
            by the AI assistant.
          </li>
          <li>
            Any job offer is subject to the usual pre-employment checks for care work, such as right-to-work,
            references and DBS checks.
          </li>
        </ul>
      </Section>

      <Section n={5} title="The AI assistant">
        <p>
          The assistant is automated and can occasionally misunderstand a message or make a mistake. Please check
          the summary it sends before you confirm your application, and tell us if anything is wrong. The assistant
          cannot promise jobs, pay rates or start dates; only our team can confirm these.
        </p>
      </Section>

      <Section n={6} title="Using the service properly">
        <p>Please do not:</p>
        <ul>
          <li>send abusive, threatening or offensive messages;</li>
          <li>apply on behalf of someone else without their permission;</li>
          <li>send bank details, passwords or other information we have not asked for;</li>
          <li>try to misuse, overload or interfere with the service.</li>
        </ul>
        <p>We may stop responding to, or block, anyone who misuses the service.</p>
      </Section>

      <Section n={7} title="WhatsApp">
        <p>
          The service runs on WhatsApp, which is provided by Meta. Your use of WhatsApp is also covered by
          WhatsApp&apos;s own terms and privacy policy. Standard data charges from your mobile provider may apply.
        </p>
      </Section>

      <Section n={8} title="Your privacy">
        <p>
          Our <Link href="/privacy-policy">Privacy Policy</Link> explains what information we collect, how we use it
          and your rights.
        </p>
      </Section>

      <Section n={9} title="Availability">
        <p>
          We aim to keep the service available at all times, but we cannot guarantee it will always be available or
          free from errors. Our recruitment team usually replies during working hours.
        </p>
      </Section>

      <Section n={10} title="Our responsibility to you">
        <p>
          We provide the service free of charge to help you apply. To the extent the law allows, we are not
          responsible for losses caused by the service being unavailable or by errors in automated replies. Nothing
          in these terms limits our responsibility where it would be unlawful to do so, including for death or
          personal injury caused by negligence, or for fraud.
        </p>
      </Section>

      <Section n={11} title="Changes to these terms">
        <p>
          We may update these terms from time to time. The latest version will always be on this page, with the
          date it was last updated.
        </p>
      </Section>

      <Section n={12} title="Governing law">
        <p>
          These terms are governed by the laws of England and Wales, and the courts of England and Wales have
          jurisdiction over any dispute.
        </p>
      </Section>

      <Section n={13} title="Contact us">
        <div className="legal-card">
          <p>
            <strong>{LEGAL.brand}</strong>
          </p>
          <p>
            <Detail value={LEGAL.registeredAddress} />
          </p>
          <p>
            Email: <Detail value={LEGAL.privacyEmail} />
          </p>
          <p>
            Phone: <Detail value={LEGAL.phone} />
          </p>
        </div>
      </Section>
    </LegalPage>
  );
}
