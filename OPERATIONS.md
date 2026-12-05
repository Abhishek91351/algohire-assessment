# Operations

## Key queues

- `allocation`
- `admit-card-bulk`
- `admit-card-priority`
- `scan-ingestion`
- `scoring`
- `notifications-sms`
- `notifications-whatsapp`
- `department-webhooks`

Workers retry with exponential back-off and failed messages move to dead-letter queues. Idempotency keys and event IDs prevent duplicate effects.

## Scaling numbers

This implementation is sized for local review rather than claims of 20 lakh public traffic. Run `npm run load` for a repeatable local baseline. Record the output before and after Redis/result-read-model integration.

## Recovery

Every event is append-only. Read models and merit lists can be rebuilt from event history. Admission cards and sheet images live behind object-storage URLs, never in application database rows.
