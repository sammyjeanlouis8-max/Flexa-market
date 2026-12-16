/**
 * Flexa Music — Independent Artist Music Licensing and Distribution Agreement
 * Contract version 1.0 (canonical text). Placeholders use {{snake_case}}.
 */
export const MUSIC_ARTIST_AGREEMENT_VERSION = "1.0";
export const MUSIC_ARTIST_AGREEMENT_TITLE =
  "INDEPENDENT ARTIST MUSIC LICENSING AND DISTRIBUTION AGREEMENT";

export type AgreementTemplateVars = {
  effective_date: string;
  agreement_id: string;
  artist_legal_name: string;
  artist_name: string;
  artist_email: string;
  artist_country: string;
  artist_address: string;
  artist_account_id: string;
  track_title: string;
  composer_name: string;
  producer_name: string;
  recording_owner: string;
  composition_owner: string;
  isrc: string;
  rights_document_ids: string;
  licensed_territory: string;
  audio_hash: string;
  artist_signature: string;
  signature_date: string;
  flexa_representative: string;
  flexa_signature: string;
  verification_id: string;
};

export const MUSIC_ARTIST_AGREEMENT_TEMPLATE = `FLEXA MUSIC

INDEPENDENT ARTIST MUSIC LICENSING AND DISTRIBUTION AGREEMENT

Contract version: ${MUSIC_ARTIST_AGREEMENT_VERSION}
Effective date: {{effective_date}}
Agreement ID: {{agreement_id}}

1. PARTIES

This Agreement is entered into between:

Flexa Technology LLC, a Florida limited liability company operating Flexa Music, hereinafter referred to as "Flexa,"

And:

* Legal name: {{artist_legal_name}}
* Artist name: {{artist_name}}
* Email: {{artist_email}}
* Country: {{artist_country}}
* Address: {{artist_address}}
* Verified account ID: {{artist_account_id}}

Hereinafter referred to as the "Artist."

2. PURPOSE

This Agreement authorizes Flexa to host, reproduce, distribute, publicly perform and digitally transmit eligible original musical works and sound recordings through its on-demand music streaming platform.

3. OWNERSHIP

The Artist retains ownership of all intellectual property rights in the submitted music.

Nothing in this Agreement transfers copyright ownership to Flexa.

4. GRANT OF LICENSE

The Artist grants Flexa a limited, non-exclusive license to:

* Store and reproduce authorized musical compositions and sound recordings.
* Encode, compress and convert audio files for technical purposes.
* Distribute authorized music through digital streaming.
* Publicly perform musical compositions and digitally transmit sound recordings on demand.
* Display authorized artist names, artwork, titles and metadata.
* Use authorized technical service providers for hosting, copyright detection and content delivery.

The license does not authorize permanent downloads, resale, synchronization with unrelated audiovisual content or other uses outside the agreed scope.

5. AUTHORIZED TERRITORY

The initial authorized territory is the United States.

Additional countries may be activated only after applicable licensing requirements have been verified and the necessary authorization obtained.

Flexa shall implement reasonable territorial access restrictions.

6. LICENSE DURATION

The Agreement remains effective for twelve months from its effective date.

Renewal requires the Artist's affirmative consent.

7. ARTIST ELIGIBILITY

The Artist must:

* Be at least eighteen years old.
* Complete identity verification.
* Provide accurate personal and professional information.
* Demonstrate authority over all rights necessary for the licensed uses.
* Disclose any existing publishing, distribution, recording or collective rights management agreements.

8. COPYRIGHT OWNERSHIP AND AUTHORIZATION

The Artist represents and warrants that:

* The Artist owns or controls the rights granted under this Agreement.
* All necessary permissions from composers, producers, performers and other rights holders have been obtained.
* The submitted music does not infringe third-party rights.
* No existing agreement prevents the Artist from granting the license.
* All submitted ownership documents and declarations are accurate.

Copyright registration alone does not establish ownership of every right required under this Agreement.

9. REQUIRED DOCUMENTATION

Flexa may require:

* Government-issued identification.
* Identity verification results.
* Original recording or production files.
* Copyright registration certificates, when available.
* Beat licensing agreements.
* Producer and collaborator agreements.
* Publishing and distribution agreements.
* Written authorizations from relevant rights holders.

Flexa may request additional evidence whenever ownership or authorization remains uncertain.

10. COPYRIGHT DETECTION

The Artist authorizes Flexa to analyze submitted recordings using AudD or other authorized audio recognition services.

A successful recognition result or absence of a match does not independently establish copyright ownership or legal authorization.

Flexa reserves the right to suspend publication pending additional verification.

11. RESTRICTED CONTENT

The initial version of Flexa Music accepts only eligible original independent music.

The following content is prohibited unless Flexa expressly authorizes it after verifying all necessary rights:

* Unauthorized remixes.
* DJ mixes.
* Unauthorized cover recordings.
* Unauthorized samples.
* Stolen recordings.
* Music subject to conflicting exclusive distribution agreements.
* Fraudulent copyright claims.

12. ANNUAL SUBSCRIPTION

The proposed annual Artist subscription fee is USD $100.

Payment shall be requested only after initial Artist eligibility approval.

Subscription payment does not guarantee publication of any recording.

Applicable taxes, cancellation terms and refund conditions shall be disclosed before payment and administered in accordance with applicable law and payment platform requirements.

13. ROYALTIES AND COMPENSATION

The initial service allows listeners to stream authorized music without a listener subscription fee.

No contractual per-stream payment is promised to the Artist under this initial model.

The Artist expressly acknowledges this compensation arrangement before signing.

Nothing in this Agreement waives mandatory royalties, statutory compensation or other payment obligations imposed by applicable law or enforceable third-party agreements.

Flexa shall not activate a recording where applicable payment or licensing obligations remain unresolved.

14. PUBLICATION APPROVAL

All submitted music is subject to review.

Flexa may assign the following statuses:

* Pending verification.
* Additional documentation required.
* Under copyright review.
* Approved.
* Rejected.
* Suspended.
* Removed.

Payment, identity verification and automated copyright detection do not independently guarantee publication.

15. COPYRIGHT COMPLAINTS AND DMCA

Flexa shall maintain a copyright complaint and removal procedure consistent with applicable United States law.

Flexa may restrict access to allegedly infringing content while investigating a complaint.

Eligible counter-notifications shall be handled according to applicable legal requirements.

Flexa may terminate accounts of repeat infringers under its published copyright policy.

16. FALSE DECLARATIONS

Providing fraudulent documents, false ownership claims or misleading licensing information constitutes a material breach of this Agreement.

Flexa may reject recordings, suspend publication or terminate the Artist's account.

17. REMOVAL AND TERMINATION

The Artist may terminate the license by providing thirty days' written or electronic notice.

Flexa may immediately restrict or remove content where infringement, fraud, security concerns or legal obligations require such action.

Following termination, Flexa shall discontinue authorized public streaming within the applicable removal period.

Limited archival copies may be retained when reasonably necessary for legal compliance, dispute resolution, security or backup retention.

18. PRIVACY AND DATA PROTECTION

Flexa shall process identity documents, copyright evidence and contractual records in accordance with its Privacy Policy and applicable law.

Confidential documents shall not be publicly accessible.

Access shall be restricted to authorized personnel and necessary service providers.

19. LIABILITY AND INDEMNIFICATION

To the extent permitted by applicable law, the Artist agrees to indemnify Flexa against third-party claims and reasonable legal expenses arising from the Artist's material breach, fraudulent declarations or unauthorized grant of intellectual property rights.

Nothing in this Agreement excludes liability that cannot lawfully be excluded or transfers responsibility for Flexa's own unlawful conduct to the Artist.

20. PLATFORM AVAILABILITY

Flexa does not guarantee uninterrupted service, minimum audience size, minimum streaming activity or commercial success.

Flexa may modify or discontinue platform features subject to applicable contractual and legal obligations.

21. GOVERNING LAW

This Agreement shall be governed by applicable United States federal law and the laws of the State of Florida, subject to mandatory legal protections and jurisdictional requirements.

Disputes shall be submitted to a court of competent jurisdiction unless the parties agree to another lawful dispute resolution procedure.

22. ELECTRONIC SIGNATURE

The parties consent to electronic contracting and electronic signatures.

Flexa shall maintain records of:

* Agreement version.
* Verified account identifier.
* Date and time of acceptance.
* Electronic signature.
* Consent records.
* Authorized recordings.
* Document integrity hash.

The Artist shall receive an accessible copy of the executed Agreement.

23. ENTIRE AGREEMENT

This Agreement and its authorized recording schedules constitute the agreement between the parties concerning the licensed music.

Material changes require affirmative acceptance.

If any provision is found unenforceable, the remaining provisions shall remain effective to the extent permitted by law.

SCHEDULE A — AUTHORIZED RECORDINGS

For each recording:

* Track title: {{track_title}}
* Artist: {{artist_name}}
* Composer: {{composer_name}}
* Producer: {{producer_name}}
* Recording owner: {{recording_owner}}
* Composition rights holder: {{composition_owner}}
* ISRC, if available: {{isrc}}
* Rights documentation: {{rights_document_ids}}
* Authorized territory: {{licensed_territory}}
* Audio file hash: {{audio_hash}}

ARTIST DECLARATION

I confirm that I have read and understood this Agreement, that I possess the necessary authority to grant the stated rights, and that the information and documents I have provided are accurate.

I voluntarily authorize Flexa Technology LLC to use the identified recordings within the scope of this Agreement.

Artist electronic signature: {{artist_signature}}

Date: {{signature_date}}

Flexa authorized representative: {{flexa_representative}}

Flexa electronic signature: {{flexa_signature}}

Agreement verification ID: {{verification_id}}

© 2026 Flexa Technology LLC.
`;

export function renderAgreementTemplate(
  vars: Partial<AgreementTemplateVars> &
    Pick<
      AgreementTemplateVars,
      | "effective_date"
      | "agreement_id"
      | "artist_legal_name"
      | "artist_name"
      | "artist_email"
      | "artist_country"
      | "artist_account_id"
      | "artist_signature"
      | "signature_date"
      | "flexa_representative"
      | "flexa_signature"
      | "verification_id"
    >,
): string {
  const filled: AgreementTemplateVars = {
    artist_address: vars.artist_address ?? "",
    track_title: vars.track_title ?? "(to be attached in Schedule A per recording)",
    composer_name: vars.composer_name ?? "",
    producer_name: vars.producer_name ?? "",
    recording_owner: vars.recording_owner ?? vars.artist_legal_name,
    composition_owner: vars.composition_owner ?? vars.artist_legal_name,
    isrc: vars.isrc ?? "",
    rights_document_ids: vars.rights_document_ids ?? "",
    licensed_territory: vars.licensed_territory ?? "United States",
    audio_hash: vars.audio_hash ?? "",
    effective_date: vars.effective_date,
    agreement_id: vars.agreement_id,
    artist_legal_name: vars.artist_legal_name,
    artist_name: vars.artist_name,
    artist_email: vars.artist_email,
    artist_country: vars.artist_country,
    artist_account_id: vars.artist_account_id,
    artist_signature: vars.artist_signature,
    signature_date: vars.signature_date,
    flexa_representative: vars.flexa_representative,
    flexa_signature: vars.flexa_signature,
    verification_id: vars.verification_id,
  };
  return MUSIC_ARTIST_AGREEMENT_TEMPLATE.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    const v = (filled as Record<string, string>)[key];
    return v == null ? "" : String(v);
  });
}
