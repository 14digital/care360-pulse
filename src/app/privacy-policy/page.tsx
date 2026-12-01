import type { Metadata } from "next";
import Link from "next/link";
import { Detail, LEGAL, LegalPage, Section } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: `Privacy Policy — ${LEGAL.brand}`,
  description: `How ${LEGAL.brand} collects, uses and protects your personal information when you apply for a care job with us on WhatsApp.`,
};

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro={
        <>
          How {LEGAL.brand} collects, uses and protects your personal information when you contact us or
          apply for a care job through WhatsApp.
        </>
      }
    >
      <Section n={1} title="Who we are">
        <p>
          {LEGAL.brand} is a UK home care provider. When you apply for a job with us on WhatsApp, we are the{" "}
          <strong>data controller</strong> for your personal information. This means we decide how and why it is
          used, and we are responsible for looking after it under the UK General Data Protection Regulation (UK
          GDPR) and the Data Protection Act 2018.
        </p>
        <div className="legal-card">
          <p>
            <strong>Company:</strong> <Detail value={LEGAL.legalName} />
          </p>
          <p>
            <strong>Company number:</strong> <Detail value={LEGAL.companyNumber} />
          </p>
          <p>
            <strong>Registered office:</strong> <Detail value={LEGAL.registeredAddress} />
          </p>
          <p>
            <strong>ICO registration:</strong> <Detail value={LEGAL.icoNumber} />
          </p>
          <p>
            <strong>Privacy contact:</strong> <Detail value={LEGAL.privacyEmail} />
          </p>
        </div>
      </Section>

      <Section n={2} title="What information we collect">
        <p>When you apply through WhatsApp, we collect the information you choose to give us, including:</p>
        <ul>
          <li>
            <strong>Identity and contact details:</strong> your name, title, date of birth, gender, WhatsApp number,
            mobile number, email address and home address.
          </li>
          <li>
            <strong>Application details:</strong> the role and branch you are applying for, your availability and
            start date, your employment history, education and training, languages, whether you can drive and have
            access to a vehicle, and why you would like to work in care.
          </li>
          <li>
            <strong>Right to work and identification:</strong> your National Insurance number, nationality and
            whether you are eligible to work in the UK.
          </li>
          <li>
            <strong>Criminal record declaration:</strong> whether you have any criminal convictions and, if so, the
            details you provide. Care roles require this by law.
          </li>
          <li>
            <strong>Equal opportunities information (optional):</strong> your ethnic group and religion.
          </li>
          <li>
            <strong>Messages and files:</strong> the messages, voice notes, photos and documents you send us on
            WhatsApp, and message details such as the time they were sent and delivered.
          </li>
        </ul>
        <p>
          Your ethnicity, religion and any criminal record information are especially sensitive. We only collect
          them because recruitment for regulated care work needs them, and we protect them with extra care.
        </p>
      </Section>

      <Section n={3} title="How our WhatsApp assistant works">
        <p>
          When you message us, an automated assistant replies first. It uses artificial intelligence (AI) to read
          your messages, ask the questions needed for your application and fill in the form for you. You can ask to
          speak to a person at any time.
        </p>
        <p>
          The assistant <strong>does not decide whether you get a job</strong>. Every application is reviewed by a
          member of our recruitment team, who makes the decision.
        </p>
      </Section>

      <Section n={4} title="How we use your information and our legal basis">
        <table className="legal-table">
          <thead>
            <tr>
              <th>What we do</th>
              <th>Legal basis</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Collect and process your job application, and contact you about it</td>
              <td>Taking steps at your request before entering into a contract with you</td>
            </tr>
            <tr>
              <td>Check your right to work in the UK</td>
              <td>Legal obligation</td>
            </tr>
            <tr>
              <td>Assess suitability for care work, including your criminal record declaration</td>
              <td>
                Legal obligation and employment law, with the safeguarding conditions in Schedule 1 of the Data
                Protection Act 2018
              </td>
            </tr>
            <tr>
              <td>Equal opportunities monitoring (ethnicity and religion)</td>
              <td>
                Your consent (giving this information is optional) and the equality-monitoring condition in the Data
                Protection Act 2018
              </td>
            </tr>
            <tr>
              <td>Run, secure and improve our WhatsApp service</td>
              <td>Our legitimate interest in running an efficient, secure recruitment process</td>
            </tr>
          </tbody>
        </table>
      </Section>

      <Section n={5} title="Who we share your information with">
        <p>We never sell your personal information. We share it only with services that help us run recruitment:</p>
        <ul>
          <li>
            <strong>Care360</strong>, our recruitment and workforce management system, where your application is
            stored and reviewed.
          </li>
          <li>
            <strong>Meta (WhatsApp)</strong>, which delivers messages between you and us. WhatsApp&apos;s own privacy
            policy also applies to your use of WhatsApp.
          </li>
          <li>
            <strong>Google (Gemini)</strong>, which provides the AI that powers our assistant.
          </li>
          <li>
            <strong>OpenAI</strong>, which we use to transcribe voice notes and read photos or documents you send.
          </li>
          <li>
            <strong>Supabase</strong> and our other hosting providers, which store our data and run our systems
            securely.
          </li>
        </ul>
        <p>
          These providers act on our instructions and must keep your information secure. We may also share
          information where the law requires it, for example with regulators or for criminal record checks.
        </p>
      </Section>

      <Section n={6} title="International transfers">
        <p>
          Some of our providers store or process data outside the UK, including in the United States. When this
          happens we make sure appropriate safeguards are in place, such as the UK International Data Transfer
          Agreement, the UK–US Data Bridge or equivalent contractual protections.
        </p>
      </Section>

      <Section n={7} title="How long we keep your information">
        <ul>
          <li>
            <strong>If you are offered a job</strong>, your application becomes part of your employment record and
            is kept in line with our employee records policy.
          </li>
          <li>
            <strong>If you are not successful, or you stop your application</strong>, we keep your application and
            messages for up to 12 months after the recruitment decision, so we can respond to any questions or
            claims, and then delete them.
          </li>
        </ul>
        <p>You can ask us to delete your information sooner — see “Your rights” below.</p>
      </Section>

      <Section n={8} title="How we keep your information safe">
        <p>
          We use encryption in transit, access controls and secure hosting to protect your information. Only staff
          who need your information for recruitment can see it, and each recruiter can only see the applicants
          assigned to them.
        </p>
      </Section>

      <Section n={9} title="Your rights">
        <p>Under UK data protection law you have the right to:</p>
        <ul>
          <li>ask for a copy of the personal information we hold about you;</li>
          <li>ask us to correct information that is wrong or incomplete;</li>
          <li>ask us to delete your information;</li>
          <li>ask us to restrict or object to how we use your information;</li>
          <li>withdraw your consent at any time, where we rely on consent;</li>
          <li>ask for your information in a portable format.</li>
        </ul>
        <p>
          To use any of these rights, message us on WhatsApp or email <Detail value={LEGAL.privacyEmail} />. We will
          reply within one month.
        </p>
      </Section>

      <Section n={10} title="Complaints">
        <p>
          If you are unhappy with how we have handled your information, please contact us first so we can try to
          put it right. You also have the right to complain to the Information Commissioner&apos;s Office (ICO), the
          UK data protection regulator, at{" "}
          <a href="https://ico.org.uk/make-a-complaint/" target="_blank" rel="noopener noreferrer">
            ico.org.uk
          </a>{" "}
          or on 0303 123 1113.
        </p>
      </Section>

      <Section n={11} title="Age">
        <p>Our roles are for adults. We do not knowingly accept applications from anyone under 18.</p>
      </Section>

      <Section n={12} title="Changes to this policy">
        <p>
          We may update this policy from time to time. The latest version will always be on this page, with the
          date it was last updated. Please also read our <Link href="/terms">Terms of Service</Link>.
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
