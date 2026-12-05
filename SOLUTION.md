# Solution decisions

## Requirement interpretation

- **Exactly-once payment**: gateway confirmations are deduplicated using callback ID and gateway reference, while payment state is owned by the finance service.
- **Deterministic allocation**: preference, application time, and application ID define a stable ordering. Re-running allocation uses the same input to produce the same result.
- **Accessibility**: ground-floor and scribe requirements are first-class applicant fields and must be consumed by the allocation implementation.
- **Sheet safety**: sheets are keyed by batch plus sheet identity and stored once. Corrupt images are quarantined.
- **Result safety**: a revision is immutable and includes key and normalisation versions. Publication is separate from result revision.
- **Result read availability**: public lookups are intended to use rebuildable read models and cached data, not live scoring services.

## Service boundaries

- Applications and payments
- Allocation and admit cards
- Scanning and scoring
- Answer keys and results
- Notifications and department delivery
- Audit and trace read model

## Broker and queues

RabbitMQ is used in Docker Compose for explicit priority queues and dead-letter destinations. Redis is used for hot read models and short TTL caches. The in-process implementation provides local repeatability while RabbitMQ is being started.

## Trade-off

The demo uses a durable JSON adapter instead of PostgreSQL unless `DATABASE_URL` is configured. This keeps the reviewed build runnable immediately while preserving the production PostgreSQL boundary. For an actual deployment, Neon or Supabase PostgreSQL should provide the external primary store.

## Outstanding limitations

The current scenario runner demonstrates the strongest core invariants and UI operations. Production PDF generation, real S3 integration, and SMTP/WhatsApp vendors should be adapters behind the same interfaces.
