# 04 — Security, Data & Architecture Science for «الميزان» (Egyptian Gold-Shop System)

> Deep research track B. Builds on `01-tech-lead-domain-architecture.md` (dual grams+money ledger,
> Next.js 16 / PostgreSQL / Prisma 7 / PWA offline outbox) and `02-designer-ux-system.md`
> (grams-first, POS not bento, anti-theft UX). Arabic-first RTL, Arabic-Indic numerals by owner
> decree, multi-tenant/multi-branch scalable, tens-of-thousands-of-dollars standard.
> Every external claim is cited; anything unverified is labelled **NEEDS CONFIRMATION** or **ESTIMATE**.
> Date: 2026-12-23 (Africa/Cairo).

## 0. Executive verdict

1. **The enemy is inside the shop, not on the internet.** Jewellery loss-prevention sources agree
   internal theft is often a bigger risk than external robbery, and the classic methods are
   software-shaped: voiding after the customer leaves, fake refunds, under-ringing, discount
   manipulation, fictitious returns, gold-rate override, old-gold overvaluation
   ([MINT](https://www.mintcover.co/post/employee-theft-jewellery-business-prevention-detection-insurance);
   [Jwellex](https://jwellex.com/prevent-fraud-jewelry-retail.php);
   [Jewellery Business / Jewelers Mutual](https://www.jewellerybusiness.com/features/inside-job-is-your-greatest-loss-threat-right-under-your-nose/2/)).
   So the security architecture is primarily an **accountability architecture**: attribution,
   maker–checker, append-only ledgers, exception analytics. OWASP hardening is necessary but secondary.
2. **Target OWASP ASVS 5.0 Level 2** (253 of 345 requirements; L2 is the recommended level for
   applications handling sensitive data), with selected Level 3 controls where grams = money
   (auth, audit logging, cryptography)
   ([ASVS 5.0 summary](https://shipreadymetrics.com/guides/frameworks/owasp-asvs);
   [chapter counts](https://olegchursin.com/notes/asvs-as-an-engineering-spec)).
   Claiming "ASVS L2" requires verifying every applicable requirement — treat it as a checklist
   with tests, not a badge.
3. **Auth split by surface:** owner phone = passkey (WebAuthn, user-verified = multi-factor
   cryptographic authenticator, AAL2 under NIST SP 800-63B-4, phishing-resistant)
   ([NIST summary](https://petronellatech.com/blog/passkeys-are-a-trap-do-not-use-them/);
   [comparison](https://ecdsa.com/compare/passkeys-vs-passwords));
   counter = registered device + per-staff PIN fast-switch (shared terminals are exactly where
   passkeys fall short, and individual PIN + device binding is the accepted pattern)
   ([BizBoxUS](https://bizboxus.com/en/blog/passkeys-vs-authenticator-apps-vs-sms/);
   [SightRadar](https://sightradar.com/blog/face-login-for-web-apps)).
   PIN alone is never an internet-facing credential.
4. **The hash chain is worthless without an external anchor.** Anyone controlling the whole log
   can recompute the chain after editing; tamper-evidence requires a head hash held outside the
   writer's control — daily anchor to owner-held export + write-once object storage, RFC 3161
   timestamp later
   ([tamper-evident logs](https://reliablecontext.com/articles/tamper-evident-logs-merkle-trees-transparency-logs);
   [anchoring](https://bastionary.com/kb/tamper-evident-audit-logs.html)).
5. **Offline sync = queue commands, never balances.** Idempotency keys + server-authoritative
   acceptance + server sequence numbers; device clocks are display-only. Two individually valid
   offline sales can be jointly invalid (same piece sold twice) — the server rejects/quarantines,
   never silently merges
   ([offline banking sync](https://oceanobe.com/news/offline-first-react-native-banking-apps/2008);
   [sync engines](https://folio.gurgul.pro/architecture/sync-engines.html)).
6. **Backups: 3-2-1-1-0 or it didn't happen.** Three copies, two media, one off-site, one
   offline/immutable, zero errors on the last restore test. CISA: offline, encrypted backups,
   regularly tested
   ([3-2-1 explained](https://cybersecurityoc.com/playbook/government/immutable-backups-3-2-1/);
   [small-business guide](https://beancount.io/blog/2026/09/24/3-2-1-backup-rule-small-business-ransomware-restore-tests-guide)).
   For a gold shop RPO ≤ 15 min (WAL/PITR) and RTO ≤ 4 h with paper fallback is the honest target.
7. **RLS is defence-in-depth, not the wall.** Superusers and BYPASSRLS roles always bypass it,
   table owners bypass unless FORCE, views run as their owner, pooled connections leak session
   settings. App role must be non-owner, non-superuser; tenant set per-transaction with SET LOCAL;
   views `security_invoker=true`; unique keys include `tenant_id`
   ([RLS pitfalls tested](https://dineshsolanki.in/blogs/postgres-row-level-security-multi-tenant/);
   [RLS guide](https://www.dopstack.com/blog/postgres-row-level-security-multi-tenant-saas)).

---

## 1. Threat model — specific to a gold shop

Assets, in the merchant's own order: **grams** (owned fine-gold position), **cash drawer**,
**price board integrity**, **customer trust/dispute proof**, **staff accountability**,
**customer PII** (national IDs of كسر sellers, photos), **availability at the counter**
(a dead till on a wedding-season Friday is a security incident commercially).

### 1.1 Insider threats (the main event)

| # | Threat | How it works in a محل دهب | Primary controls |
|---|---|---|---|
| T1 | Gram shaving / stock skimming | Small pieces pocketed; weight recorded slightly less on intake, difference accumulated; فصوص over-deduction on كسر buy | Tag-level tracking 100%, gross/stone/net stored separately, scale-captured weight (not typed) where hardware allows, tag-vs-scale delta alerts (0.05g amber / 0.2g block, per report 02), daily جرد by weight, surprise counts |
| T2 | Fake returns / refund fraud | Return processed for item never brought back; cash refund pocketed; rapid return same employee same day | Return must reference original invoice + piece tag scan + weigh-in; cash refund above threshold = maker–checker; rapid-return exception rule ([anomaly rules](https://jewlyly.com/blog/pos-anomaly-detection-for-jewelers-rule-set-weekly-triage)) |
| T3 | Post-tender void | Sale rung, customer pays cash and leaves, sale voided, cash pocketed — "the classic pattern" ([Jewlyly](https://jewlyly.com/blog/pos-anomaly-detection-for-jewelers-rule-set-weekly-triage); [MINT](https://www.mintcover.co/post/employee-theft-jewellery-business-prevention-detection-insurance)) | No void of posted documents at all — reversal only, owner/manager approval, reason code; every post-tender reversal is a high-priority owner alert |
| T4 | Under-ringing / discount drift | Invoice less than correct, difference pocketed or gifted to relative; مصنعية discounted below floor | Server-computed totals (UI never computes money), discount caps per role, below-floor = approval event, discount distribution analytics per employee |
| T5 | Price-board manipulation | Board lowered before a sale to accomplice, raised after; or sell at correct rate, record lower | Board is versioned + permissioned (owner/manager), every invoice snapshots board version, board changes are audit events + owner push notification, stale-board gate on POS |
| T6 | Old-gold (كسر) overvaluation | Overvalue scrap bought from accomplice, excess cash split; karat upgraded on paper (18 recorded as 21) | كسر buy above gram/EGP threshold = maker–checker; seller ID recorded; karat test result field; buy price derived from board minus configured deduction, not free-typed |
| T7 | Workshop/supplier collusion | فاقد (wastage) inflated, grams written off, kickbacks ([Jewelers Mutual tactics](https://www.jewellerybusiness.com/features/inside-job-is-your-greatest-loss-threat-right-under-your-nose/2/)) | Wastage % per workshop with tolerance band + variance approval; gram account statements both sides sign; settlement requires owner |
| T8 | PIN sharing / attribution collapse | Staff share PINs, "the till did it", accountability evaporates | PIN is attribution, not secrecy: fast switch, photo/avatar confirm, PIN + device binding, anomaly detection (same PIN two branches, impossible hours), owner-visible "who is on till now" |
| T9 | Ex-employee access | Fired salesperson still knows PIN/password, logs in from home, exports customer list | Instant disable (one tap, owner phone), session/device revocation, PINs never work off registered devices, export = owner-only + audited |
| T10 | Custody (أمانات/إصلاح) theft | Customer's piece swapped/lost, claimed "never received" | Custody intake photo + weight + printed receipt with QR; custody grams excluded from owned position; release requires receipt scan + PIN |
| T11 | Layaway/حجز manipulation | Deposit pocketed, reservation never recorded; piece sold twice | حجز locks piece state machine; deposit is a money posting; double-sale race quarantined (§7) |

Segregation of duties is the textbook control — no single employee controls a whole transaction,
manager approval for voids/refunds/discounts, daily counts, rotation of counters
([MINT](https://www.mintcover.co/post/employee-theft-jewellery-business-prevention-detection-insurance)).
In a 3-person shop full SoD is impossible; **maker–checker with owner PIN + exception analytics
is the realistic substitute**, and the product must say so honestly instead of pretending.

### 1.2 External / technical threats

| # | Threat | Notes | Primary controls |
|---|---|---|---|
| T12 | Device theft (counter PC, owner phone, tablet) | Till holds cached prices/pieces/balances; phone holds the keys to the kingdom | Device registry + remote revoke; encrypted disk (BitLocker/FileVault — **NEEDS CONFIRMATION** per shop hardware); short session + PIN re-entry; owner phone passkey + remote wipe guidance; cached data minimised, no margins cached for sales role |
| T13 | Ransomware on counter PC / server | Attackers hunt reachable backups first ([CISA via CSOC](https://cybersecurityoc.com/playbook/government/immutable-backups-3-2-1/)) | Cloud system of record (till is replaceable), 3-2-1-1-0 backups (§6), least-privilege till account, no admin on counter PC, EDR/Defender, paper fallback procedure |
| T14 | Credential phishing (owner) | Fake login page harvests password; owner is non-technical | Passkey (origin-bound, nothing to phish), no password-only path for owner, SMS codes avoided (restricted authenticator under NIST 800-63B-4) ([BizBoxUS](https://bizboxus.com/en/blog/passkeys-vs-authenticator-apps-vs-sms/)) |
| T15 | Supplier/workshop disputes | "You owe me 40g" vs "25g" — paper دفتر is the only proof | Signed gram statements, every issue/return a document both sides can print, audit chain + anchor makes history provable (§5) |
| T16 | Customer dispute / chargeback of trust | "You deducted too much for stones" | Invoice snapshots weight breakdown + deduction % printed (report 01 §3.4); showable breakdown by construction |
| T17 | Robbery / coercion | Physical; system must not make it worse | No vault-combination or cash-location data in app; duress considerations are out of scope — do not store safe codes, ever. Quick-lock button on till |
| T18 | Vendor lock-in / vendor death | Merchant's دفتر is now our database | Weekly owner export (Excel/PDF/JSON), documented data model, export is a trust feature not a churn risk |
| T19 | Multi-tenant cross-leak | One shop sees another's grams/margins — existential for SaaS | §8 RLS discipline + tenant-scoping tests in CI |
| T20 | Clock manipulation | Device clock set back to backdate a sale at yesterday's board | Server timestamps authoritative; client time stored as claim only; board version snapshot makes backdating visible |

### 1.3 What we explicitly do NOT defend against in Phase 1
Nation-state attackers, physical robbery, owner-vs-owner fraud (the owner is root of trust),
scale hardware tampering (mitigated only by delta alerts + calibration discipline — مصلحة الموازين
calibration is a process control, **NEEDS CONFIRMATION** with merchant).

---

## 2. OWASP ASVS 5.0 mapped controls

ASVS 5.0.0 (May 2025): 345 requirements, 17 chapters, L1=70 / L2=+183 / L3=+92
([counts](https://olegchursin.com/notes/asvs-as-an-engineering-spec);
[levels](https://shipreadymetrics.com/guides/frameworks/owasp-asvs)).
**Target: L2 complete + named L3 controls.** Mapping to الميزان:

| ASVS chapter | الميزان control (concrete) |
|---|---|
| V1 Encoding/Sanitization | Parameterised queries via Prisma only; no raw SQL string building; output encoding in React; Arabic text is data, never markup |
| V2 Validation/Business Logic | Zod schemas on every mutation; server recomputes all gram/money math; state-machine transitions validated server-side; discount/board/void rules as business-logic tests |
| V3 Web Frontend | CSP without unsafe-inline, HSTS, frame-ancestors none, no sensitive data in localStorage (outbox in IndexedDB is operational data, encrypted at rest by device — see §9), subresource integrity where CDN used (prefer self-hosted fonts) |
| V4 API/Web Service | One mutation layer; rate limits per device/user; idempotency keys required on posting endpoints; payload size caps; no unbounded lists (Sindibad invariant) |
| V5 File Handling | Piece/custody/ID photos: type sniffing, re-encode, size cap, private bucket, signed URLs short-lived, EXIF stripped (GPS in customer photos is PII) |
| V6 Authentication | §3 below; Argon2id for any password fallback ([OWASP params via summary](https://harut8.github.io/system-design/identity/08-storing-credentials-and-tokens-at-rest/)); breached-password check; throttling + lockout with owner alert |
| V7 Session Management | Server-side sessions, rotation on privilege change, idle timeout on till (configurable, default 10 min → PIN re-entry, not full logout), absolute timeout owner phone |
| V8 Authorization | RBAC + branch scope + maker–checker (§4); figures follow role, fail closed; negative tests per role (sales cannot fetch margin even via API) |
| V9 Self-contained Tokens | Prefer opaque server sessions; if JWT used: short life, audience/issuer checks, no sensitive claims |
| V10 OAuth/OIDC | Only if social login ever added — it should not be for staff; skip in Phase 1 |
| V11 Cryptography | §9: TLS 1.2+ (1.3 preferred), AES-256-GCM envelope for PII fields, SHA-256 hash chain, no home-made crypto |
| V12 Secure Communication | HTTPS everywhere incl. internal service calls; HSTS preload after stability |
| V13 Configuration | Secrets in manager, never repo/env files in git; security headers; dependency scanning + `npm audit` zero (Sindibad constitution); pinned versions |
| V14 Data Protection | §11 privacy; minimisation; retention; export/delete workflows |
| V15 Secure Coding/Architecture | Threat model (this doc), tenant isolation tests, audit-chain verification job |
| V16 Security Logging | §5 + §10: structured logs, no PII/secrets in logs, alerting on auth/board/reversal events |
| V17 WebRTC | N/A — document as not applicable |

Verification method: each applicable requirement gets a test or a checklist line in repo
(`docs/security/asvs-l2.md`), reviewed per release. **ESTIMATE:** initial mapping + tests
3–5 dev-days; keeping it true is the real cost.

---

## 3. Authentication — PIN vs password vs passkeys, per surface

The mistake is one auth method for everyone. الميزان has three surfaces with different physics:

### 3.1 Owner phone (remote, high value) → passkey first
- WebAuthn passkey with user verification (face/fingerprint/device PIN) is a multi-factor
  cryptographic authenticator satisfying AAL2 alone under NIST SP 800-63B-4, and is
  phishing-resistant because the credential is origin-bound
  ([NIST reading](https://petronellatech.com/blog/passkeys-are-a-trap-do-not-use-them/);
  [passkeys vs passwords](https://ecdsa.com/compare/passkeys-vs-passwords)).
- Synced passkeys cap at AAL2 (not AAL3); device-bound keys reach AAL3
  ([key custody guide](https://nhimg.org/passkeys-vs-hardware-security-keys-guide)) — AAL2 is
  proportionate for a gold shop; offer a hardware key as Phase 2 upsell for multi-branch owners.
- Enrol **two** credentials at onboarding (phone + second device or printed recovery codes kept
  in the shop safe). Recovery is the real attack surface
  ([NHIMG](https://nhimg.org/passkeys-vs-hardware-security-keys-guide)) — a weak reset flow undoes
  the passkey. No SMS reset (restricted authenticator
  ([BizBoxUS](https://bizboxus.com/en/blog/passkeys-vs-authenticator-apps-vs-sms/))).
- Fallback password: long passphrase, Argon2id, breached-list check, only usable with a second
  factor for sensitive actions (board change, export, user admin = step-up auth).

### 3.2 Counter till (shared, standing, customer watching) → registered device + staff PIN
- Shared terminals have no personal authenticator per user; the accepted pattern is individual
  login with short PIN plus device/badge binding, never shared passwords
  ([BizBoxUS](https://bizboxus.com/en/blog/passkeys-vs-authenticator-apps-vs-sms/);
  [shared-kiosk analysis](https://sightradar.com/blog/face-login-for-web-apps)).
- Design: till device is enrolled once by owner (device certificate / long-lived device token in
  OS keychain where available, else httpOnly cookie + fingerprint signals — label honestly as
  weaker). Staff switch = tap avatar + 4–6 digit PIN on big keypad (report 02). PIN is
  **attribution**, verified server-side, rate-limited per device, hashed Argon2id, never usable
  from an unenrolled device or the internet.
- PIN sharing cannot be prevented cryptographically; make it visible: "on till now" indicator,
  impossible-travel/hour anomalies, sales-pattern shifts per PIN in weekly exception report.
- Idle lock 10 min (configurable) → PIN re-entry. Quick-lock button for robbery/privacy (T17).

### 3.3 Manager/accountant (own device, occasional) → password + TOTP or passkey
Passkey preferred; TOTP acceptable; SMS only as last resort with owner approval.

### 3.4 Sessions & devices
- Server-side session registry: every session = user + device + branch + created/last-seen/IP;
  owner sees «الأجهزة المسجلة» and revokes in one tap; revocation is immediate (server check per
  request, not JWT expiry).
- Ex-employee flow: disable user → all sessions/devices revoked → PIN dead → audit event → owner
  confirmation screen lists what was revoked. Test this flow; it will be used in anger.
- New device enrolment = owner approval (push to owner phone) + audit. Device loss = revoke +
  outbox on that device is treated as untrusted until reviewed (§7).

---

## 4. Authorization — RBAC + maker–checker

Roles (from report 01): Owner, Manager, Sales, Cashier, Accountant/Viewer. Rules:

1. **Permissions are verbs on documents**, not page access: `invoice.create`, `invoice.reverse`,
   `board.publish`, `discount.above_floor`, `scrap.buy.above_threshold`, `workshop.settle`,
   `closing.approve_variance`, `export.data`, `user.admin`, `price.view_cost`…
2. **Maker–checker thresholds** (configurable per tenant, defaults **ESTIMATE** — validate with
   merchant): reversal of posted invoice; cash refund; discount below مصنعية floor; كسر buy
   > 50g or > EGP threshold; board change > x% intraday; جرد variance > 0.2g; workshop wastage
   beyond tolerance; opening-balance edits (owner only, always).
   Checker = different person where staffing allows, else owner PIN step-up — and the audit record
   says which mode was used (honest disclosure).
3. **Branch scope** is part of every permission check; manager of branch A has zero rights in B
   unless granted. Cross-branch transfers are two documents (out/in) with in-transit state.
4. **Figures follow role, fail closed** (Sindibad constitution): margin/cost/profit fields are
   absent from API responses for Sales/Cashier, not hidden in UI. Negative tests in CI.
5. **No super-admin backdoor.** Vendor support access = time-boxed, owner-approved, read-only by
   default, fully audited, visible to owner in «سجل الدخول». This is a sales feature in a trade
   built on trust.

---

## 5. Audit hash chain — verification & external anchoring

Design (per tenant chain, or per tenant+branch — decide at schema time; per-tenant is simpler
and sufficient until branch volume hurts):

```
event_hash = SHA-256(prev_hash || canonical_json(event))
```
Canonical form pinned in spec: sorted keys, integers for mg/piasters, UTC ISO timestamps,
explicit nulls. Canonicalisation is where honest verification goes to die
([hash chaining guide](https://bastionary.com/kb/tamper-evident-audit-logs.html)) — write the
spec, test vectors in repo.

- **Written in the same transaction** as the business mutation (data + audit + chain head commit
  together or none), chain head row locked `SELECT … FOR UPDATE` to serialise writers
  ([implementation pattern](https://dev.to/damienharper/tamper-evident-audit-logs-in-php-a-hash-chain-signed-checkpoints-and-what-they-cost-1mgj)).
  Accept the serialisation cost: a gold shop posts tens of documents/day, not thousands/second.
- **Append-only enforced in DB:** app role gets INSERT/SELECT only on ledger+audit tables;
  `REVOKE UPDATE, DELETE`; optional BEFORE UPDATE/DELETE trigger raising exception as second wall
  ([append-only Postgres](https://www.waterutility.org/core-architecture-sdwa-compliance-taxonomy/audit-trail-data-lineage/building-append-only-audit-logs-in-postgresql/);
  [SOX audit schema](https://www.supplychaininventory.org/core-architecture-data-mapping-for-reconciliation/audit-trail-and-compliance-for-reconciliation/designing-a-sox-compliant-audit-log-schema/)).
  Note honestly: triggers/grants stop the app and accidents; a DBA/superuser can still rewrite —
  that's what anchoring is for.
- **Verification job:** nightly recompute chain per tenant (paged, yields — Sindibad lesson),
  alert on mismatch; owner dashboard shows «سلسلة التدقيق سليمة ✓ آخر تحقق …» with date.
  Verification that nobody sees is theatre; the owner-visible green check is the product.
- **External anchoring (the part that makes it evidence):** daily head hash + closing summary
  exported to (a) owner-held channel (email/WhatsApp summary he keeps), (b) write-once object
  storage (Object Lock / WORM retention) under separate credentials. Once anchored, rewriting
  history produces a head that no longer matches the witnessed value; deniability window = time
  between anchors ([anchoring](https://bastionary.com/kb/tamper-evident-audit-logs.html);
  [tamper-evident theory](https://reliablecontext.com/articles/tamper-evident-logs-merkle-trees-transparency-logs)).
  Phase 2: RFC 3161 trusted timestamp on daily anchor; Phase 3: Merkle tree with inclusion proofs
  if dispute volume justifies (proving one invoice without replaying the whole chain).
- **What goes in an event:** actor, role, device, branch, document UUID, action, reason code,
  before/after for config (board, thresholds), gram/money deltas. **Never** PINs, passwords,
  full national IDs, or photo bytes.

---

## 6. Backup, RPO/RTO, restore drills — sized for a shop

Targets (**ESTIMATE**, validate against hosting choice):
- **RPO ≤ 15 minutes** for posted documents (managed Postgres PITR/WAL archiving);
  offline till outbox is the other half — unsynced documents exist on the till + printed receipt.
- **RTO ≤ 4 hours** to a working till (new device + login + sync), **≤ 15 minutes** to paper
  fallback (printed invoice book + later-entry workflow from report 01 migration plan).
- Retention: daily 35 days, weekly 12 weeks, monthly 12 months (tax/dispute horizon —
  **NEEDS CONFIRMATION** with accountant on Egyptian record-retention expectations).

3-2-1-1-0 implementation:
1. Live Postgres (managed, PITR).
2. Nightly logical backup (`pg_dump` custom format) to object storage, different account/region.
3. Immutable copy: Object Lock retention ≥ 35 days, credentials that cannot delete
   ([immutable backups](https://cybersecurityoc.com/playbook/government/immutable-backups-3-2-1/)).
4. Weekly owner export (Excel + PDF closing summaries + JSON) delivered to owner — his copy,
   outside our control entirely. This doubles as the audit anchor channel (§5).
5. **Restore drill monthly**, automated: restore last night's backup into scratch DB, run
   integrity checks (row counts, ledger zero-sum, chain verification sample), time it, log result,
   alert on failure. "A backup that has never been restored is a hypothesis"
   ([restore tests](https://beancount.io/blog/2026/09/24/3-2-1-backup-rule-small-business-ransomware-restore-tests-guide)).
   Quarterly: full drill from the immutable copy to isolated environment.
6. Backups encrypted (provider at-rest + backup-file encryption with key in secrets manager);
   restore keys escrowed — losing the key = losing the backup, document who holds what.

Disaster scenarios rehearsed, not imagined: counter PC ransomware (replace till, revoke device,
sync), cloud region loss (restore to new region from immutable copy), accidental tenant deletion
(soft-delete + 30-day grace + PITR), vendor death (owner exports + documented schema),
shop fire/theft of PC+paper (cloud is truth, جرد from system vs vault).

---

## 7. Offline sync — conflict resolution for ledger events

Principle: **queue commands, not state; balances are derived, never synced**
([offline-first banking](https://oceanobe.com/news/offline-first-react-native-banking-apps/2008)).
Last-writer-wins is for display names, never for grams
([sync engines](https://folio.gurgul.pro/architecture/sync-engines.html)).

Protocol:
1. Every offline document: client UUID (idempotency key, stable across retries), device ID,
   device sequence number, actor PIN attribution, board version snapshot, client timestamp
   (**claim only**), payload hash.
2. Outbox in IndexedDB, append-only, drained in order; at-least-once delivery + server dedupe by
   UUID = effectively once ([outbox pattern](https://kayavak.com/software-engineering/mobile-engineering/ch05)).
3. Server acceptance is authoritative and deterministic: validate against current state
   (piece still in stock? board version known? thresholds?), assign server sequence + server
   timestamp, recompute totals with shared domain package, flag any delta vs provisional totals.
4. **Conflicts are business decisions, not merges:**
   - Same piece sold on two tills → first accepted wins; second is **quarantined** as
     «عملية تحتاج مراجعة المعلم» with both documents shown; never silently accepted or dropped
     (report 01 invariant 8).
   - Board changed while till offline → document keeps its snapshot board; if board age exceeds
     tenant limit, sale requires manager override at sync review; stale-board gate warns at till.
   - Customer/supplier balance movements commute (postings append) — no conflict by construction.
   - Config edits (thresholds, categories) = server-wins with version check; till never edits config offline.
5. Clock skew: ordering, closing dates, and board validity use server time; device time shown
   only as «وقت الجهاز». Hybrid logical clocks are over-engineering here — server sequence suffices
   because there is one authority ([clocks](https://folio.gurgul.pro/architecture/sync-engines.html)).
6. Provisional UI honesty: offline documents labelled «غير مؤكدة بعد» until acked; drawer/position
   figures show confirmed + pending split. The merchant must never mistake provisional for truth.
7. Outbox security: payloads signed with device key (HMAC) so a stolen till can't forge documents
   after revocation; server rejects documents from revoked devices into quarantine, not the bin —
   the sale may be real even if the device is compromised.
8. Sync health is owner-visible: last sync per device, pending count, oldest pending age; alert
   if till unsynced > tenant threshold (e.g. 4 working hours).

---

## 8. Data integrity invariants & Postgres multi-tenancy

### 8.1 Invariants enforced in DB, not just app (extends report 01 §5.5)
- Integer mg / piasters everywhere; `CHECK (net_mg = gross_mg - stone_mg)`, weights ≥ 0,
  karat purity rational from master table, money sign conventions per posting type.
- **Zero-sum per document:** gram postings sum to zero per transfer, money postings balance per
  document — deferred constraint trigger validating at commit
  ([immutable ledger pattern](https://uraantech.online/insights/postgresql-immutable-double-entry-ledger)).
- Piece state machine transitions via conditional UPDATE (`WHERE state='in_stock'`) — double-sale
  impossible online by construction; row locks (`SELECT … FOR UPDATE`) on piece/balance rows
  inside posting transactions; SERIALIZABLE only where measured necessary (it retries under
  contention; pessimistic locks on hot rows are predictable at shop scale).
- Unique constraints include `tenant_id` (constraint checks bypass RLS and can leak existence
  across tenants) ([RLS pitfalls](https://dineshsolanki.in/blogs/postgres-row-level-security-multi-tenant/)):
  `UNIQUE(tenant_id, tag_code)`, `UNIQUE(tenant_id, document_uuid)`, `UNIQUE(tenant_id, branch_id, sequence)`.
- Document sequences gapless per branch+type where tax law may require (**NEEDS CONFIRMATION**);
  offline documents get provisional numbers, final sequence assigned at server acceptance —
  printed receipt shows both if they differ.
- Foreign keys composite with tenant: `(tenant_id, piece_id)` references `(tenant_id, id)` so a
  cross-tenant reference is structurally impossible, not just filtered.
- No `UPDATE`/`DELETE` grants on postings/audit for app role (§5); corrections = reversals.
- Derived balances materialised only as cache with `as_of_sequence`; rebuild-from-postings job
  tested; any drift = alert, never silent fix.

### 8.2 RLS done correctly (defence-in-depth)
- App connects as dedicated role: **not** superuser, **not** BYPASSRLS, **not** table owner;
  migrations run as owner; `FORCE ROW LEVEL SECURITY` on tenant tables as safety net
  ([RLS guide](https://www.dopstack.com/blog/postgres-row-level-security-multi-tenant-saas);
  [owner bypass tested](https://www.hvr.biz/articles/topic.php?slug=setting-up-postgres-row-level-security-for-a-multi-tenant-ho)).
- Tenant context per transaction: `set_config('app.tenant_id', $1, true)` (SET LOCAL semantics);
  session-level SET leaks across pooled connections
  ([pool leak](https://dineshsolanki.in/blogs/postgres-row-level-security-multi-tenant/)).
  Policy uses `nullif(current_setting('app.tenant_id', true), '')` → unset = no rows (fail closed).
- Views `security_invoker = true`; SECURITY DEFINER functions treated as code that must filter
  tenant itself; materialised views per-tenant or none
  ([leaky views](https://dineshsolanki.in/blogs/postgres-row-level-security-multi-tenant/)).
- Permissive policies OR together — one careless policy reopens the wall; policy changes reviewed
  like auth code, with tests: tenant A cannot read/write/count tenant B rows via API, views,
  exports, or error messages.
- Prisma note: RLS + Prisma requires the per-transaction set_config inside the same transaction
  as queries (interactive transactions / client extension); verify with integration tests against
  real Postgres, not mocks. **NEEDS CONFIRMATION** at scaffold: exact Prisma 7 extension pattern.
- Escape hatch: a tenant that outgrows shared DB (chain, regulator, paranoia) migrates to
  dedicated DB — schema identical, `tenant_id` retained. Design for it, don't build it Phase 1.

---

## 9. Encryption, secrets, keys

- **In transit:** TLS everywhere (browser↔server, server↔Postgres, server↔object storage,
  server↔ETA later); HSTS; no plaintext internal hops
  ([encryption layers](https://bitsandtheory.com/lessons/system-design-fundamentals/security-for-system-design/encryption-and-key-management)).
- **At rest:** provider disk/volume encryption as baseline (protects stolen media, not a
  compromised running service — say so honestly), plus **application-level envelope encryption**
  for the truly sensitive fields: national ID numbers, ID photos, custody photos. Per-object data
  key, AES-256-GCM, key-encryption key in KMS/secrets manager, never beside the data
  ([OWASP Cryptographic Storage](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html);
  [envelope pattern](https://rodgrid.io/learn/concept-secrets-encryption)).
  Piece photos (merchandise) = private bucket + signed URLs is proportionate; ID photos get envelope.
- **Searchable PII:** national ID lookup by HMAC blind index (keyed hash), never plaintext index.
- **Secrets:** manager-injected at runtime, per-service identity, rotation schedule + on-incident
  rotation, never in repo/images/logs/chat
  ([secrets management](https://cloudmash.dev/learn/hld/security-in-system-design/encryption-keys-and-secrets/)).
  Separate credentials for: app DB role, migration role, backup writer (write-only to immutable
  bucket), anchor writer, ETA (Phase 2). Backup credential must not be able to delete backups.
- **Passwords/PINs:** Argon2id (OWASP parameters), per-user salt; PINs additionally peppered with
  server-side secret so DB leak alone doesn't enable offline PIN cracking (4-digit space is tiny —
  pepper + rate limit + device binding together make PIN viable).
- **Signing keys:** device HMAC keys (§7), audit anchor signing key (Phase 2) — each single-purpose,
  cryptoperiod defined, rotation rehearsed.

---

## 10. Performance budgets & observability

Budgets (**ESTIMATE** targets, measure from day one; CWV thresholds LCP ≤2.5s / INP ≤200ms /
CLS ≤0.1 at p75 are the public yardstick
([CWV budgets](https://webstandardsconsortium.com/standards/core-web-vitals-budgets/);
[thresholds](https://seoryon.com/academy/core-web-vitals-inp)) — a till must beat them):
- POS interactions: tap-to-paint < 100ms locally (offline-first UI), scan-to-line < 300ms,
  sale completion (online) < 1s p95 server posting; quote < 3s end-to-end (report 02).
- Owner dashboard LCP < 2.5s on mid-range Android over 4G; JS budget ≤ 300KB compressed initial
  route; Arabic font subset self-hosted, `font-display: swap` with metric-matched fallback (CLS).
- Server: posting transaction p95 < 200ms; dashboard queries paged/bounded (no unbounded lists);
  chain verification and OR snapshots are background jobs, never request-path.
- DB: indexes justified by EXPLAIN (Sindibad invariant); `(tenant_id, branch_id, created_at)`,
  `(tenant_id, tag_code)`, partial indexes for open custody/reservations.

Observability:
- Structured JSON logs (request id, tenant, actor, device, document UUID) — **no PII, no secrets,
  no gram/money payloads in logs** beyond IDs.
- Metrics: posting latency, sync lag per device, outbox depth, failed logins, board changes,
  reversals, جرد variances, backup/restore drill results, chain verification status.
- Alerts that reach a human: owner push for board change / reversal / variance / new device /
  disabled user; vendor alert for backup failure, chain mismatch, error-rate spike, cert expiry.
- Exception analytics (the anti-fraud layer): weekly owner report — voids/reversals per employee,
  rapid returns, discount distribution, كسر buy patterns, wastage outliers, PIN anomalies.
  Rules tuned to shop volume after a month of baseline
  ([anomaly playbook](https://jewlyly.com/blog/pos-anomaly-detection-for-jewelers-rule-set-weekly-triage)).
  Present as «حاجات تستاهل نظرة» not accusations — false positives are normal in this trade.
- Uptime/status honesty: in-app «حالة النظام» (last sync, last backup, chain verified) — the
  merchant sees the same truth we do.

---

## 11. Deployment & updates for non-technical shops

- **Zero shop-side servers.** Cloud-hosted, till = browser/PWA on shop PC, owner = phone PWA.
  Nothing to patch in the shop except the browser (auto-update) and OS.
- PWA update discipline: stable SW URL, `Cache-Control: no-cache` on SW script, versioned caches,
  network-first navigations, cache-first hashed assets, **prices/stock network-only or
  stale-labelled**, user-consented activation banner («في تحديث جاهز — هيتطبق بعد ما تخلص
  الفاتورة») — never force-reload mid-sale; old release cache retained for open tabs
  ([PWA update trap](https://dev.to/techhub_asia/the-pwa-update-trap-why-users-get-stuck-on-old-releases-and-how-to-ship-safely-4k7a);
  [SW updates](https://tutorialscenter.com/pwa/service-worker-updates);
  [caching strategies](https://webcentauri.com/blog/service-worker-caching-strategies)).
- API compatibility window: server accepts outbox documents from previous N client versions;
  schema migrations expand-then-contract; feature flags per tenant for gradual rollout;
  deploy outside shop peak hours (configurable per tenant timezone — Africa/Cairo default).
- Rollback plan per release; DB migrations additive by default (Sindibad invariant); every release
  notes in plain Arabic inside app («إيه الجديد»).
- Onboarding kit: device enrolment QR, printed fallback invoice book, one-page Arabic
  «لو النت قطع / لو الجهاز وقع» card by the till. Support channel with screen-share consent flow.
- Hardware: scale/printer via Web Serial on Chrome/Edge (report 01 §4); driver-less where
  possible; Arabic thermal printing tested on real units before promising.

---

## 12. Privacy — customer IDs & photos (Egypt PDPL)

Egypt's Personal Data Protection Law (Law 151 of 2020) applies to electronically processed
personal data; consent is the default gate absent another lawful ground, collection must be for a
legitimate specified purpose, retention no longer than the purpose needs, with controller/processor
duties including security measures and records
([law text PDF](https://eg.andersen.com/wp-content/uploads/2025/06/Law-No.-151-OF-2020.pdf);
[obligations summary](https://lexlint.io/l/eg-no-151-2020-promulgating-personal-data-protec)).
**NEEDS CONFIRMATION** with Egyptian counsel: executive-regulations status, licensing/DPO duties
as applied to a SaaS vendor + small merchant, and whether كسر-seller ID recording is legally
required (anti-fencing) or customary — that determines lawful basis and retention.

Product rules regardless of legal minimums:
- Minimise: record ID only where the transaction type needs it (كسر buy, custody), mask in UI
  (last 4), full value envelope-encrypted (§9), access = owner/manager + audited every view.
- Photos: piece/custody photos are business records; customer face/ID photos are PII — separate
  bucket, separate retention, EXIF stripped, never in exports by default.
- Retention schedule per data class (invoices/ledger: long, tax-driven; ID images: shortest
  defensible; marketing contacts: consent-based, opt-out). Deletion workflow that respects ledger
  immutability: erase PII fields, keep anonymised postings — audit log redaction path designed in
  advance ([audit erasure note](https://www.drawdb.app/blog/audit-log-table)).
- Customer rights handling: access/correction/erasure requests routed to merchant (controller)
  with vendor tooling; breach notification runbook with timelines (**NEEDS CONFIRMATION** on
  statutory windows).
- No selling/sharing customer data, no ads SDKs, no third-party trackers in the app. Say it in
  Arabic in the contract — trust is the product.

---

## 13. Prioritised control list

Effort = dev-days **ESTIMATE** for a small senior team; cost = recurring infra **ESTIMATE**/month
at ≤50 tenants. "Phase 1 must" = ship-blockers for first paying shop.

### Phase 1 must
| Control | Effort | Cost |
|---|---|---|
| RBAC verbs + branch scope + fail-closed figures + negative tests | 3–5d | — |
| Maker–checker thresholds + reversal-only corrections | 2–3d | — |
| Owner passkey + recovery codes; staff PIN + device enrolment/revoke; session registry | 4–6d | — |
| Append-only postings/audit (grants + trigger), hash chain in-transaction, nightly verification, owner-visible status | 3–4d | — |
| Daily anchor: owner export + write-once object storage | 1–2d | ~$1–5 |
| Offline outbox: UUID idempotency, server-authoritative acceptance, quarantine, provisional labelling, device HMAC | 5–8d | — |
| DB invariants: integer mg/piasters, zero-sum trigger, composite tenant FKs, unique-with-tenant, state-machine conditional updates | 2–3d | — |
| RLS: non-owner app role, FORCE, SET LOCAL tenant, security_invoker views, isolation tests | 2–3d | — |
| Backups 3-2-1-1-0 + PITR + automated monthly restore drill + owner weekly export | 2–3d | ~$10–40 |
| TLS/HSTS/CSP/headers, Argon2id + PIN pepper, rate limits, secrets manager, dependency scanning | 2d | ~$0–20 |
| Envelope encryption for national IDs/ID photos, blind index, masked UI, audited access | 2–3d | KMS ~$1–5 |
| Structured logs/metrics/alerts (board, reversal, variance, new device, backup fail) | 2–3d | ~$0–25 |
| Exception report v1 (reversals, rapid returns, discounts, board changes per employee) | 2d | — |
| PWA update discipline + API compatibility window + Arabic release notes | 1–2d | — |
| Privacy: minimisation, retention config, export/delete tooling, no trackers | 1–2d | — |
| ASVS L2 checklist mapped with tests (applicable subset) | 3–5d | — |

### Phase 2
| Control | Effort | Cost |
|---|---|---|
| RFC 3161 timestamping on daily anchor; signed checkpoints | 1–2d | TSA fees **NEEDS CONFIRMATION** |
| Hardware security key option for owners; TOTP for managers | 2d | keys at cost |
| Anomaly analytics v2 (baselines per employee, wastage/كسر pattern rules) | 3–5d | — |
| ETA integration security (cert custody in KMS/HSM, signing audit) | with ETA feature | — |
| Vendor support access: time-boxed, owner-approved, audited | 2d | — |
| Penetration test (external) + ASVS L2 full verification | external | **ESTIMATE** $3k–10k |
| Multi-branch transfer controls + in-transit gram tracking | with feature | — |

### Later
| Control | Trigger |
|---|---|
| Merkle inclusion proofs for single-invoice dispute proof | Dispute volume / accountant demand |
| Dedicated-DB tenant tier | Chain customer / regulatory demand |
| RFID tray audit integration | Hardware economics (report 01 Phase 3) |
| SIEM export, SOC monitoring | Tenant count / enterprise contracts |
| ASVS L3 full | If الميزان ever holds client money directly — it should not |

---

## 14. Open questions for fieldwork / counsel
1. كسر-seller ID: legally required? Retention period? (lawful basis + retention schedule)
2. PDPL executive regulations: vendor licensing/DPO duties at our scale?
3. Invoice sequence gaplessness + record retention years (tax) — accountant confirmation.
4. Merchant's counter hardware: disk encryption available? Browser/OS versions? Scale model?
5. Staff count/roles reality: is maker–checker with a second human possible, or owner-PIN only?
6. Insurance: does fidelity/jewellers-block cover require specific controls we should mirror?
   ([fidelity context](https://www.mintcover.co/post/employee-theft-jewellery-business-prevention-detection-insurance))

## Sources
Insider fraud: [MINT](https://www.mintcover.co/post/employee-theft-jewellery-business-prevention-detection-insurance) ·
[Jwellex](https://jwellex.com/prevent-fraud-jewelry-retail.php) ·
[Jewellery Business](https://www.jewellerybusiness.com/features/inside-job-is-your-greatest-loss-threat-right-under-your-nose/2/) ·
[Jewlyly anomaly rules](https://jewlyly.com/blog/pos-anomaly-detection-for-jewelers-rule-set-weekly-triage)
ASVS: [levels](https://shipreadymetrics.com/guides/frameworks/owasp-asvs) ·
[chapters](https://olegchursin.com/notes/asvs-as-an-engineering-spec)
Auth: [NIST passkeys](https://petronellatech.com/blog/passkeys-are-a-trap-do-not-use-them/) ·
[passkeys vs passwords](https://ecdsa.com/compare/passkeys-vs-passwords) ·
[key custody](https://nhimg.org/passkeys-vs-hardware-security-keys-guide) ·
[MFA choice](https://bizboxus.com/en/blog/passkeys-vs-authenticator-apps-vs-sms/) ·
[shared terminals](https://sightradar.com/blog/face-login-for-web-apps)
Audit chain: [theory](https://reliablecontext.com/articles/tamper-evident-logs-merkle-trees-transparency-logs) ·
[anchoring](https://bastionary.com/kb/tamper-evident-audit-logs.html) ·
[implementation](https://dev.to/damienharper/tamper-evident-audit-logs-in-php-a-hash-chain-signed-checkpoints-and-what-they-cost-1mgj)
Backups: [3-2-1-1-0](https://cybersecurityoc.com/playbook/government/immutable-backups-3-2-1/) ·
[restore tests](https://beancount.io/blog/2026/09/24/3-2-1-backup-rule-small-business-ransomware-restore-tests-guide) ·
[small business](https://redbison.dev/blog/3-2-1-backup-rule-ransomware)
Sync: [commands not balances](https://oceanobe.com/news/offline-first-react-native-banking-apps/2008) ·
[sync engines](https://folio.gurgul.pro/architecture/sync-engines.html) ·
[outbox](https://kayavak.com/software-engineering/mobile-engineering/ch05)
Postgres/RLS: [pitfalls tested](https://dineshsolanki.in/blogs/postgres-row-level-security-multi-tenant/) ·
[guide](https://www.dopstack.com/blog/postgres-row-level-security-multi-tenant-saas) ·
[owner bypass](https://www.hvr.biz/articles/topic.php?slug=setting-up-postgres-row-level-security-for-a-multi-tenant-ho) ·
[append-only](https://www.waterutility.org/core-architecture-sdwa-compliance-taxonomy/audit-trail-data-lineage/building-append-only-audit-logs-in-postgresql/) ·
[ledger](https://uraantech.online/insights/postgresql-immutable-double-entry-ledger)
Crypto/secrets: [OWASP storage](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html) ·
[envelope](https://rodgrid.io/learn/concept-secrets-encryption) ·
[secrets](https://cloudmash.dev/learn/hld/security-in-system-design/encryption-keys-and-secrets/)
Performance/PWA: [CWV budgets](https://webstandardsconsortium.com/standards/core-web-vitals-budgets/) ·
[PWA updates](https://dev.to/techhub_asia/the-pwa-update-trap-why-users-get-stuck-on-old-releases-and-how-to-ship-safely-4k7a) ·
[caching](https://webcentauri.com/blog/service-worker-caching-strategies)
Privacy: [PDPL text](https://eg.andersen.com/wp-content/uploads/2025/06/Law-No.-151-OF-2020.pdf) ·
[obligations](https://lexlint.io/l/eg-no-151-2020-promulgating-personal-data-protec)
