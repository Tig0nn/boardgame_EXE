# One existing VietQR Pro checkout: conditional deployment proposal

Local source only. Deployment, private binding configuration and a metadata-only
database recovery need separate Owner approval. Do not repeat provider create.

## Trust boundary

The configured merchant primary MB account remains unchanged. VietQR Pro can
return a different, alphanumeric per-order virtual account. An account prefix,
regex, GET signature or hosted checkout page alone is not primary-account mapping
proof and never establishes signed VND settlement provenance.

The deployment may load at most two exact per-order bindings from a private file.
No API client can supply or change a binding. Each binds project, channel,
orderCode, linkId, primary recipient, exact VA, MB BIN 970422, 29000 VND, reviewed
evidence digest and Owner approval reference. Cross-order, cross-link, arbitrary
recipient or missing configuration fails closed. Without the file, legacy exact
primary-account checks remain in force.

Evidence is labeled either independently `MAPPING_VERIFIED` (merchant order or
payOS support evidence), or explicitly `OWNER_RISK_ACCEPTED`. The latter is an
Owner decision accepting unresolved mapping, not a claim of verified mapping.
Both require an exact tuple; risk acceptance does not permit arbitrary VAs.

## Private configuration after approval

- `EXE_PILOT_RECIPIENT_BINDINGS_FILE`: absolute private Render Secret File path.
- `EXE_PILOT_RECIPIENT_BINDINGS_SHA256`: SHA-256 of that exact file, independently
  checked against the reviewed approval artifact before deployment.
- Keep actual account numbers and the binding file out of Git, chat and logs.
- Do not replace `EXE_PILOT_RECIPIENT_ACCOUNT` with an order-specific VA.
- Keep DB `purchases_enabled=false`; set runtime `EXE_PILOT_PURCHASES=0` during
  the separately approved rollout. Restoring an existing order and processing a
  valid settlement remain available with new purchases OFF.

File schema (field descriptions, **not an executable binding**):

```text
[{projectRef, channel, orderCode, linkId, primaryAccountNumber,
  virtualAccountNumber, bin: "970422", amountVnd: 29000, currency: "VND",
  evidence: {source, mappingStatus, sha256, reference, reviewedAt,
             ownerApprovalReference}}]
```

`source` is `payos_merchant_order`, `payos_support_confirmation`, or
`owner_risk_accepted`; only the last may use `mappingStatus=OWNER_RISK_ACCEPTED`.
`reviewedAt` must be an ISO timestamp not in the future. References are bounded
safe identifiers. A self-authored JSON file/checksum is not independent evidence;
the operator must validate the approved tuple and its underlying evidence.

## Recovery transaction and fulfillment

The separately reviewed one-order transaction locks settings and the order,
verifies the exact existing buyer/order/channel/epoch/link, no payment facts,
attempts=1, and purchases OFF. It changes only `link_id`, `checkout_url`, and
`status` from creating to pending. It MUST leave `currency_verified=false` and
all financial, identity, attempt and entitlement fields unchanged. No DDL or
additional DB privileges are needed. An interrupted transaction is checked
read-only before any subsequent action; never retry blindly.

The recovered order has no retained signed-create VND proof. Signed GET cannot
promote its currency provenance, even if GET reports PAID. It remains pending
until a valid signed webhook supplies VND, amount, exact order/link and the
approved recipient tuple. If the webhook omits BIN, BIN is bound by the reviewed
merchant/channel/VA configuration; any supplied wrong BIN is rejected. SDK
signature verification precedes parsing. Primary+explicit VA and exact VA as
accountNumber are accepted; an incorrect/missing bound VA is refused. Settlement
continues through the existing durable inbox and atomic receipt/entitlement
transaction; no client/manual Premium grant is introduced.

If a signed webhook is missing or uses a different recipient representation,
stop and reconcile the existing transaction. Do not set currency_verified from
GET, relax recipient validation, create another order, or take a second payment.

## Local QA

Unit tests use the pinned official SDK with an injected offline transport and
synthetic credentials only. `pilot-vietqr.integration.ts` reproduces a create
response rejected by the old primary-account check, rehearses metadata recovery
without a second POST, and checks wrong VA rejection, unproven GET refusal,
signed-webhook atomic fulfillment, duplicate delivery and A/B isolation with
new purchases OFF. Run with the existing disposable local integration harness.
No local success is evidence that the live order is paid or that its VA mapping
is independently verified.

Official references:
- https://payos.vn/docs/cau-hoi-thuong-gap/ (question 6)
- https://payos.vn/docs/tich-hop-webhook/kiem-tra-du-lieu-voi-signature/
