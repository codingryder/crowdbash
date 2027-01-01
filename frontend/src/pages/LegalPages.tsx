import { Link } from 'react-router-dom';
import { useSeo } from '../hooks/useSeo';

/**
 * Terms of Service and Privacy Policy for Crowdbash as a live voice-rooms
 * platform. Reasonable boilerplate, NOT a substitute for a lawyer's review
 * before the platform scales beyond friends-and-family testing — see the
 * TODO near the top of each page for what to flag with counsel.
 */

const PAGE_STYLE: React.CSSProperties = {
  paddingTop: 80,
  paddingBottom: 80,
  minHeight: '100vh',
  fontFamily: "'Instrument Sans', system-ui, sans-serif",
};

const CONTAINER: React.CSSProperties = {
  maxWidth: 760,
  margin: '0 auto',
  padding: '0 24px',
  color: 'var(--text2)',
  fontSize: 15,
  lineHeight: 1.7,
};

const H1_STYLE: React.CSSProperties = {
  fontFamily: "'Cabinet Grotesk', sans-serif",
  fontSize: 38,
  fontWeight: 900,
  letterSpacing: '-1px',
  color: 'var(--text)',
  marginBottom: 8,
};

const META_STYLE: React.CSSProperties = {
  color: 'var(--muted)',
  fontSize: 13,
  marginBottom: 36,
};

const H2_STYLE: React.CSSProperties = {
  fontFamily: "'Cabinet Grotesk', sans-serif",
  fontSize: 20,
  fontWeight: 800,
  color: 'var(--text)',
  marginTop: 36,
  marginBottom: 12,
};

const EFFECTIVE_DATE = 'January 2027';

export function TermsPage() {
  useSeo({
    title: 'Terms of Service | Crowdbash',
    description:
      'Crowdbash Terms of Service — live voice rooms on any topic, plus football watchalongs. Eligibility, conduct, and platform rules.',
    path: '/terms',
  });
  return (
    <div style={PAGE_STYLE}>
      <div style={CONTAINER}>
        {/* TODO: lawyer review before scaling beyond friends-and-family. */}
        <Breadcrumb />
        <h1 style={H1_STYLE}>Terms of Service</h1>
        <p style={META_STYLE}>Effective: {EFFECTIVE_DATE}</p>

        <p>
          Welcome to Crowdbash. These Terms of Service (&quot;Terms&quot;) govern your
          use of Crowdbash — a live voice-rooms platform operated by Coding
          Ryder (&quot;we&quot;, &quot;us&quot;). By creating an account or using the platform,
          you agree to these Terms.
        </p>

        <h2 style={H2_STYLE}>1. What Crowdbash is</h2>
        <p>
          Crowdbash lets people drop into live audio rooms on any topic and
          talk to each other in real time. Anyone can listen for free without
          signing in. Signed-in users can start rooms on topics of their
          choice, join football watchalongs as spectators, and request to
          speak on stage at a host&apos;s discretion. Crowdbash carries no entry
          fees, no deposits, no wallets, no winnings pools, and no real-money
          stakes of any kind.
        </p>

        <h2 style={H2_STYLE}>2. Eligibility</h2>
        <ul style={{ paddingLeft: 20 }}>
          <li>You must be <strong>18 years of age or older</strong> to create a Crowdbash account, start a room, or speak on stage.</li>
          <li>You agree to provide accurate signup details and not impersonate anyone else.</li>
          <li>You are responsible for complying with the laws that apply where you live. Crowdbash may not be available in every jurisdiction.</li>
        </ul>

        <h2 style={H2_STYLE}>3. Starting a room</h2>
        <p>
          When you start a room, the topic you enter is reviewed before the
          room goes live. Topics that promote hate, harassment, explicit
          adult content, illegal activity, self-harm, private data of other
          people, spam, or impersonation are rejected. We may also close an
          approved room at any time if the conversation inside it breaks
          these rules.
        </p>
        <p>
          As a host you are responsible for how the room is moderated. You
          can mute speakers, remove participants, and close the room. Hosts
          who repeatedly host rooms that break these rules may be barred from
          starting new rooms.
        </p>

        <h2 style={H2_STYLE}>4. Community standards</h2>
        <p>
          In every room — match watchalongs and user-started topic rooms
          alike — the following are not allowed:
        </p>
        <ul style={{ paddingLeft: 20 }}>
          <li>Hate speech, slurs, threats, sexual harassment, or targeted harassment of individuals or groups.</li>
          <li>Sharing another person&apos;s private information (phone, address, ID, medical or financial details) without their consent.</li>
          <li>Explicit sexual content, content sexualizing minors in any form, or content glorifying violence.</li>
          <li>Promoting illegal activity, drug sales, weapons, self-harm, or suicide methods.</li>
          <li>Coordinated disinformation, deepfakes of real people, or impersonation of a public figure or organisation.</li>
          <li>Spam, scams, unsolicited promotion, multi-level marketing, or links to malicious content.</li>
        </ul>
        <p>
          We may remove content, close rooms, and suspend or permanently
          terminate accounts that break these standards.
        </p>

        <h2 style={H2_STYLE}>5. Audio, chat, and what we keep</h2>
        <p>
          Live audio is streamed room-to-room in real time and, as of the
          effective date above, is <strong>not recorded or stored</strong> by
          Crowdbash. Text chat inside a room is stored so it can be shown to
          people who join late and so we can review reports. Room topics and
          the identities of hosts and speakers are also stored. If we ever
          begin recording audio, we will tell participants before any
          recording starts.
        </p>

        <h2 style={H2_STYLE}>6. Your content</h2>
        <p>
          You keep ownership of the room topics, chat messages, and speech
          you share. By using Crowdbash you grant us a limited licence to
          transmit your audio to other participants, to display your chat
          messages in the room, and to retain your content as described in
          section 5 so we can operate the service. We do not train AI models
          on your audio or chat.
        </p>

        <h2 style={H2_STYLE}>7. Account &amp; security</h2>
        <p>
          You are responsible for your account credentials and for all
          activity under your account. You agree not to share your account,
          automate gameplay or participation, exploit bugs, or interfere with
          other users&apos; experience. We may suspend or terminate accounts
          that violate these Terms.
        </p>

        <h2 style={H2_STYLE}>8. Acceptable use</h2>
        <ul style={{ paddingLeft: 20 }}>
          <li>No abusive, harassing, or unlawful content in rooms, chat, or usernames.</li>
          <li>No automation, bots, or scripts.</li>
          <li>No reverse-engineering, scraping, or unauthorised commercial use.</li>
          <li>No multi-accounting to evade bans or to manipulate room activity.</li>
          <li>No recording of another room&apos;s audio or chat without the host&apos;s and speakers&apos; consent.</li>
        </ul>

        <h2 style={H2_STYLE}>9. Content &amp; intellectual property</h2>
        <p>
          Crowdbash branding, design, and software are owned by us. For
          football watchalongs, team names, fixture data, and live scores are
          sourced from public sports feeds and used for fan-engagement
          purposes; all third-party marks belong to their respective owners.
          Crowdbash is not affiliated with, endorsed by, or sponsored by any
          league, broadcaster, or club.
        </p>

        <h2 style={H2_STYLE}>10. Disclaimers &amp; limitation of liability</h2>
        <p>
          Crowdbash is provided &quot;as is&quot;. We make no warranty about
          uninterrupted availability, real-time score accuracy (which depends
          on third-party feeds), voice quality, or the content of what other
          users say in a room. To the maximum extent permitted by law, our
          aggregate liability for any claim arising out of your use of the
          platform is limited to ₹500.
        </p>

        <h2 style={H2_STYLE}>11. Changes to these Terms</h2>
        <p>
          We may update these Terms from time to time. Material changes will
          be surfaced in the app on your next sign-in, and continued use
          after such notice constitutes acceptance.
        </p>

        <h2 style={H2_STYLE}>12. Governing law</h2>
        <p>
          These Terms are governed by the laws of India. Any dispute will be
          subject to the exclusive jurisdiction of the competent courts at
          Bengaluru, India.
        </p>

        <h2 style={H2_STYLE}>13. Contact</h2>
        <p>
          Questions about these Terms? Reach us at{' '}
          <a href="mailto:connect@codingryder.com" style={{ color: 'var(--green)' }}>
            connect@codingryder.com
          </a>
          .
        </p>
      </div>
    </div>
  );
}

export function PrivacyPage() {
  useSeo({
    title: 'Privacy Policy | Crowdbash',
    description:
      'How Crowdbash collects, uses, and protects your data. Live voice-rooms platform privacy practices.',
    path: '/privacy',
  });
  return (
    <div style={PAGE_STYLE}>
      <div style={CONTAINER}>
        {/* TODO: lawyer review before scaling. */}
        <Breadcrumb />
        <h1 style={H1_STYLE}>Privacy Policy</h1>
        <p style={META_STYLE}>Effective: {EFFECTIVE_DATE}</p>

        <p>
          This Privacy Policy explains what information Crowdbash collects,
          how we use it, and the choices you have. We aim to collect only
          what is needed to run the live voice-rooms experience.
        </p>

        <h2 style={H2_STYLE}>1. Information we collect</h2>
        <ul style={{ paddingLeft: 20 }}>
          <li><strong>Account details:</strong> first name, last name, email address, optional phone number.</li>
          <li><strong>Rooms you start:</strong> the topic you enter, when the room went live, and the moderation decision that approved it.</li>
          <li><strong>Usage data:</strong> rooms you join, whether you spoke on stage, chat messages you sent, reactions you tapped.</li>
          <li><strong>Device data:</strong> browser, IP address, device type — used for security, session stability, and abuse prevention.</li>
          <li><strong>Acceptance log:</strong> the timestamp at which you accept these Terms and Privacy Policy.</li>
        </ul>
        <p>
          We do <strong>not</strong> record or store the live audio inside a
          room. If we ever start recording, we will tell participants in the
          room before any recording begins.
        </p>

        <h2 style={H2_STYLE}>2. How we use it</h2>
        <ul style={{ paddingLeft: 20 }}>
          <li>To run the service (route you to the room, display chat, count listeners, keep hosts in control of the stage).</li>
          <li>To send transactional email — sign-in OTPs, safety notices.</li>
          <li>To moderate room topics before they go live, and to review reports of abuse in a room.</li>
          <li>To prevent fraud, abuse, ban evasion, and multi-accounting.</li>
          <li>To improve product features based on aggregated usage patterns.</li>
        </ul>

        <h2 style={H2_STYLE}>3. Sharing</h2>
        <p>
          We do not sell your personal data. Limited sharing happens with:
        </p>
        <ul style={{ paddingLeft: 20 }}>
          <li>Service providers we rely on (email delivery, hosting, database, voice infrastructure, real-time score feeds, topic-moderation models).</li>
          <li>Authorities, where required by law.</li>
        </ul>
        <p>
          Room topics you enter are sent to a third-party moderation model
          (Google Gemini) solely to decide whether the topic is allowed. The
          topic text is not used to train that model.
        </p>

        <h2 style={H2_STYLE}>4. Cookies &amp; storage</h2>
        <p>
          We use browser local storage to keep you signed in. We do not use
          third-party advertising cookies on Crowdbash.
        </p>

        <h2 style={H2_STYLE}>5. Data retention</h2>
        <p>
          We keep your account data for as long as your account is active.
          Chat messages in a room are retained for up to 30 days after the
          room closes. If you ask us to delete your account, we will remove
          personal data within 30 days, except where retention is required
          for legal, accounting, or fraud-prevention purposes.
        </p>

        <h2 style={H2_STYLE}>6. Your rights</h2>
        <p>
          You can request access, correction, or deletion of your personal
          data by writing to{' '}
          <a href="mailto:connect@codingryder.com" style={{ color: 'var(--green)' }}>
            connect@codingryder.com
          </a>
          .
        </p>

        <h2 style={H2_STYLE}>7. Children</h2>
        <p>
          Crowdbash is intended for users aged 18 and over. We do not
          knowingly collect data from anyone under 18.
        </p>

        <h2 style={H2_STYLE}>8. Changes</h2>
        <p>
          We will surface material changes to this Privacy Policy in-app on
          your next sign-in. Continued use after notice constitutes
          acceptance.
        </p>

        <h2 style={H2_STYLE}>9. Contact</h2>
        <p>
          Privacy questions? Reach us at{' '}
          <a href="mailto:connect@codingryder.com" style={{ color: 'var(--green)' }}>
            connect@codingryder.com
          </a>
          .
        </p>
      </div>
    </div>
  );
}

function Breadcrumb() {
  return (
    <div style={{ marginBottom: 24, fontSize: 12, color: 'var(--muted)' }}>
      <Link to="/" style={{ color: 'var(--green)' }}>Crowdbash</Link>
      {' · Live voice rooms on anything'}
    </div>
  );
}
