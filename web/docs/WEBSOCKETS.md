# WebSocket API

## URL and browser rule

Connect directly to `wss://<backend-host>/ws/v1/events/`.

Vercel rewrites cannot proxy WebSocket upgrades; the client must connect to the backend host, not the Vercel frontend domain.

## Auth flow

1. `POST /api/v1/ws/ticket/` (with your bearer token) — returns `{"ticket": "...", "expires_in": 60, "ws_path": "/ws/v1/events/"}`.
2. Connect within 60 seconds: `wss://<backend-host>/ws/v1/events/?ticket=<ticket>`.
3. Each ticket is **single-use** — request a fresh ticket on every connect or reconnect.

## Close codes

| Code | Meaning |
|------|---------|
| 4001 | Missing, invalid, already-used ticket, or inactive user |
| 4003 | Expired ticket (issued > 60 s ago) |
| HTTP 403 on upgrade | Origin not in `WS_ALLOWED_ORIGINS` |

Codes 4001 and 4003 are delivered through the normal `onclose` event (`event.code`) **after the socket opens**, never as an HTTP error. The server accepts the upgrade first, then closes with the appropriate code, so your `onclose` handler will always fire.

**Client rules for close codes:**

- On **4001** or **4003**: request a new ticket (`POST /api/v1/ws/ticket/`) and reconnect with exponential backoff.
- After **3 consecutive 4001s** without a successful connection: stop reconnecting and prompt the user to sign in again.
- A code **1006** at connect time (abnormal closure) usually means the Origin was rejected (HTTP 403) or the server is unreachable — the socket never opened. Show a "live updates unavailable" state and fall back to REST polling; do not keep attempting WebSocket connections.

## Envelope

Every server-sent event has this shape:

```json
{
  "type": "payment.settled",
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "ts": "2024-12-04T10:30:00.000Z",
  "data": { ... }
}
```

**Deduplication rule:** track received `id` values; if you see the same `id` twice, discard the duplicate.

## Keepalive

The server sends `{"type": "ping", "ts": "..."}` every 25 seconds. Reply with `{"type": "pong"}` (optional — the server ignores missing pongs).

## Delivery guarantee

Delivery is **at-most-once**. On every connect and reconnect, refetch the relevant REST state before relying on WebSocket events. Keep REST polling as a fallback.

**Reconnect strategy:** exponential backoff starting at 1 s, doubling up to 30 s max, plus random jitter on each attempt.

## Allowed origins

Allowed origins are configured via `WS_ALLOWED_ORIGINS`. Non-browser tools (curl, Postman, etc.) must send an `Origin` header matching one of the allowed origins, otherwise the upgrade is rejected with HTTP 403.

---

## Payment events

### `payment.settled`

**When it fires:** after a MoMo collection or disbursement reaches a successful terminal state — the ledger has been updated and the wallet balance reflects the final state.

**Who receives it:** the wallet owner (the authenticated user who owns the wallet). For Save Me contributions, the saver (wallet owner) receives the event; the contributing partner's phone number is never included in the payload.

**Complete envelope example:**
```json
{
  "type": "payment.settled",
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "ts": "2024-12-04T10:30:00.000Z",
  "data": {
    "payment_id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    "reference": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
    "idempotency_key": "contrib-2024-12-04-001",
    "amount": "50.00",
    "direction": "in",
    "purpose": "contribution",
    "goal_id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
    "circle_id": null,
    "wallet_balance": "0.00",
    "status": "succeeded"
  }
}
```

**REST endpoints to refetch after this event:**
- `GET /api/v1/wallet/` — updated wallet balance
- `GET /api/v1/goals/<goal_id>/` — updated goal balance (when `goal_id` is non-null)
- `GET /api/v1/wallet/transactions/` — latest transaction list
- `GET /api/v1/payments/<payment_id>/` — confirmed payment status

---

### `payment.failed`

**When it fires:** after a MoMo collection or disbursement reaches a failed or expired terminal state.

**Who receives it:** the wallet owner. For Save Me contributions, the saver receives the event; the payer's phone number is never included.

**Reason codes:**

| Code | Meaning |
|------|---------|
| `timeout` | The attempt expired or timed out before the provider responded |
| `provider_error` | Any other failure |

More specific codes (`insufficient_funds`, `declined`, `cancelled`) are reserved for later; clients must treat any unknown reason as `provider_error`.

`payment.failed` carries no `wallet_balance` field. After a failed withdrawal, the client should refetch `GET /api/v1/wallet/` to get the restored balance.

For provider errors that occur at initiation time, the REST call also returns an error; the REST response is authoritative and the event is a convenience.

**Complete envelope example:**
```json
{
  "type": "payment.failed",
  "id": "660e8400-e29b-41d4-a716-446655440001",
  "ts": "2024-12-04T10:35:00.000Z",
  "data": {
    "payment_id": "b2c3d4e5-f6a7-8901-bcde-f12345678901",
    "reference": "g58bd21c-69dd-5483-b678-1f13c3d4e580",
    "idempotency_key": "contrib-2024-12-04-002",
    "amount": "25.00",
    "direction": "in",
    "purpose": "contribution",
    "goal_id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
    "circle_id": null,
    "reason": "timeout",
    "status": "expired"
  }
}
```

**REST endpoints to refetch after this event:**
- `GET /api/v1/wallet/` — wallet balance (unchanged for failed IN; restored for failed OUT after reversal)
- `GET /api/v1/wallet/transactions/` — latest transaction list
- `GET /api/v1/payments/<payment_id>/` — confirmed failed status

---

## Notification events

### `notification.new`

**When it fires:** immediately after a new in-app notification row is created for the user. Deduplicated notifications (same `deduplication_key`) do not fire a second event.

**Who receives it:** the owner of the notification.

**Complete envelope example:**
```json
{
  "type": "notification.new",
  "id": "770e8400-e29b-41d4-a716-446655440002",
  "ts": "2024-12-04T10:40:00.000Z",
  "data": {
    "notification_id": "c3d4e5f6-a7b8-9012-cdef-234567890123",
    "title": "Save Me Approved",
    "body": "Your Save Me request for Holiday Fund was approved. Payment is on the way.",
    "unread_count": 4,
    "deep_link_type": "saveme",
    "deep_link_id": "d4e5f6a7-b8c9-0123-def0-345678901234"
  }
}
```

`deep_link_type` is one of `"goal"`, `"saveme"`, `"circle"`, or `null` for kinds without a navigable target. `deep_link_id` is the UUID of the linked resource, or `null`.

**REST endpoints to refetch after this event:**
- `GET /api/v1/notifications/` — full notifications list
- `GET /api/v1/notifications/unread-count/` — updated unread badge count

---

## Save Me events

### `saveme.requested`

**When it fires:** when a saver creates a Save Me request. One event is sent per eligible partner.

**Who receives it:** each eligible accepted partner of the goal — one event per partner user.

**Complete envelope example:**
```json
{
  "type": "saveme.requested",
  "id": "880e8400-e29b-41d4-a716-446655440003",
  "ts": "2024-12-04T10:45:00.000Z",
  "data": {
    "request_id": "e5f6a7b8-c9d0-1234-ef01-456789012345",
    "goal_id": "f6a7b8c9-d0e1-2345-f012-567890123456",
    "requester_name": "Ama",
    "amount": "200.00"
  }
}
```

**REST endpoint to refetch:**
- `GET /api/v1/saveme/incoming/` — list of incoming Save Me requests pending your action

---

### `saveme.approved`

**When it fires:** when a partner approves the request by supplying their PIN and the payment is initiated.

**Sequence note:** `saveme.approved` arrives when the partner approves; the money arrives later as `payment.settled` to the saver.

**Who receives it:** the saver only.

**Complete envelope example:**
```json
{
  "type": "saveme.approved",
  "id": "990e8400-e29b-41d4-a716-446655440004",
  "ts": "2024-12-04T10:50:00.000Z",
  "data": {
    "request_id": "e5f6a7b8-c9d0-1234-ef01-456789012345",
    "goal_id": "f6a7b8c9-d0e1-2345-f012-567890123456",
    "amount": "200.00",
    "approved_by_name": "Kwame"
  }
}
```

**REST endpoint to refetch:**
- `GET /api/v1/saveme/requests/<request_id>/` — updated request status

---

### `saveme.declined`

**When it fires:** when every eligible partner has declined, leaving no one who can still approve. Partial declines (some partners still pending) produce no event.

**Who receives it:** the saver only.

**Complete envelope example:**
```json
{
  "type": "saveme.declined",
  "id": "aa0e8400-e29b-41d4-a716-446655440005",
  "ts": "2024-12-04T10:55:00.000Z",
  "data": {
    "request_id": "e5f6a7b8-c9d0-1234-ef01-456789012345",
    "goal_id": "f6a7b8c9-d0e1-2345-f012-567890123456",
    "amount": "200.00"
  }
}
```

**REST endpoint to refetch:**
- `GET /api/v1/saveme/requests/` — updated request list

---

### `saveme.closed`

**When it fires:** when a request moves to a terminal state that the recipient should stop acting on. Three reasons are possible:

| `reason` | Meaning | Who receives it |
|----------|---------|-----------------|
| `"handled"` | Another partner approved; your action is no longer needed | Every partner except the approver |
| `"expired"` | Request passed its expiry time without approval | Every still-pending partner **and** the saver |
| `"cancelled"` | Saver cancelled the request | Every still-pending partner |

**When a client receives `saveme.closed`, it must stop displaying the request as actionable.**

**Complete envelope example (reason: handled):**
```json
{
  "type": "saveme.closed",
  "id": "bb0e8400-e29b-41d4-a716-446655440006",
  "ts": "2024-12-04T11:00:00.000Z",
  "data": {
    "request_id": "e5f6a7b8-c9d0-1234-ef01-456789012345",
    "goal_id": "f6a7b8c9-d0e1-2345-f012-567890123456",
    "reason": "handled"
  }
}
```

**REST endpoint to refetch:**
- `GET /api/v1/saveme/incoming/` — updated incoming requests list

---

### `partner.invite.accepted`

**Who receives it:** the goal owner (the saver who created the invite).

**When it fires:** when the invited person accepts via the SMS link. Does not fire for re-opens of a used or expired link.

**Complete envelope example:**
```json
{
  "type": "partner.invite.accepted",
  "id": "cc0e8400-e29b-41d4-a716-446655440007",
  "ts": "2024-12-04T12:00:00.000Z",
  "data": {
    "invite_id": "a1b2c3d4-e5f6-7890-ab12-cdef01234567",
    "goal_id": "b2c3d4e5-f6a7-8901-bc23-def012345678",
    "circle_id": null,
    "partner_name": "Efua",
    "role": "observer"
  }
}
```

`circle_id` is always `null` for goal partners.

**REST endpoint to refetch:**
- `GET /api/v1/goals/{goal_id}/partners/` — updated partner list

---

### `partner.invite.declined`

**Who receives it:** the goal owner.

**When it fires:** when the invited person declines via the SMS link (or uses the stop link). Does not fire for re-opens of a used or expired link.

**Complete envelope example:**
```json
{
  "type": "partner.invite.declined",
  "id": "dd0e8400-e29b-41d4-a716-446655440008",
  "ts": "2024-12-04T12:01:00.000Z",
  "data": {
    "invite_id": "a1b2c3d4-e5f6-7890-ab12-cdef01234567",
    "goal_id": "b2c3d4e5-f6a7-8901-bc23-def012345678",
    "circle_id": null,
    "partner_name": "Efua"
  }
}
```

**REST endpoint to refetch:**
- `GET /api/v1/goals/{goal_id}/partners/` — updated partner list

---

### `circle.member.joined`

**Who receives it:** all other currently JOINED members of the circle (not the member who just joined).

**When it fires:** when a member's status becomes JOINED — either an existing user accepts the invite via the SMS link, or the registration hook completes an `accepted_pending_signup` join. Accepting a circle invite before signing up does not fire this event; it fires only once the registration completes the join.

**Complete envelope example:**
```json
{
  "type": "circle.member.joined",
  "id": "ee0e8400-e29b-41d4-a716-446655440009",
  "ts": "2024-12-04T12:02:00.000Z",
  "data": {
    "circle_id": "c3d4e5f6-a7b8-9012-cd34-ef0123456789",
    "member_id": "d4e5f6a7-b8c9-0123-de45-f01234567890",
    "member_name": "Kofi"
  }
}
```

**REST endpoint to refetch:**
- `GET /api/v1/circles/{circle_id}/` — updated circle detail and member count
- `GET /api/v1/circles/{circle_id}/members/` — updated member list

---

### `circle.contribution`

**Who receives it:** all currently JOINED members of the circle who have a registered account, **except** the member who made the contribution.

**When it fires:** when a circle member's payment is settled and credited to their goal.

**Amount visibility:** `amount` follows the same rule as the circle activity feed — it is a decimal string in GHS when the circle has `show_amounts` enabled, and `null` otherwise.

**Complete envelope example (amounts visible):**
```json
{
  "type": "circle.contribution",
  "id": "ff0e8400-e29b-41d4-a716-446655440010",
  "ts": "2024-12-04T12:03:00.000Z",
  "data": {
    "circle_id": "c3d4e5f6-a7b8-9012-cd34-ef0123456789",
    "member_id": "d4e5f6a7-b8c9-0123-de45-f01234567890",
    "member_name": "Kofi",
    "amount": "30.00",
    "percent": "15.00"
  }
}
```

When the circle hides amounts, `amount` is `null`. `percent` is always present and represents the contributing member's progress toward their personal goal target.

**REST endpoint to refetch:**
- `GET /api/v1/circles/{circle_id}/activity/` — updated circle activity feed
