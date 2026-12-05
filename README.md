# Fintrackr

A personal investment-tracking backend that consolidates portfolios across
multiple broker accounts into one consistent view.

## The Problem

For over 8 years, I managed my investments using fragmented Google Sheets.
With assets scattered across different brokers, getting a true consolidated
view of my cost basis, realized profits, and per-lot dividend allocations
became too painful and prone to error. I needed a reliable system to track
exactly what I own and how it performs. Fintrackr is the engineering answer
to that real-world problem.

## Features and Scope

Fintrackr focuses strictly on core portfolio management:
- Records every cash and asset movement: deposits, withdrawals, buys, sells, dividends.
- Calculates cost basis by specific identification and attributes dividends
  to individual acquisition lots.
- Treats an append-only transaction ledger as the single source of truth;
  holdings are a derived, cached view.

Scope boundaries for v1:
- Single user (personal use only)
- Single currency (IDR only, no foreign exchange handling)
- Manual data entry (no automated broker API integrations yet)

## Architecture

A modular monolith built with Spring Modulith, applying hexagonal
architecture and Domain-Driven Design inside each module. Three bounded
contexts: **Portfolio Management** (acquisitions, sells, dividends, holdings),
**Brokerage** (broker accounts, cash balance, fees), and **Asset Catalog**
(reference data). Module boundaries are enforced by a Modulith verification
test, not by convention.

The full model lives in [Domain Model v1](docs/domain/domain-model.md).

Key decisions are recorded as ADRs in [docs/adr](docs/adr):
- [ADR-001: Modular Monolith over Microservices](docs/adr/0001-modular-monolith.md)
- [ADR-002: Testing Strategy](docs/adr/0002-testing-strategy.md)
- [ADR-003: Cross-aggregate Cash Invariant](docs/adr/0003-cross-aggregate-cash-invariant.md)
- [ADR-004: Transaction Ledger as Source of Truth](docs/adr/0004-transaction-ledger-source-of-truth.md)
- [ADR-005: Specific Identification Cost Basis](docs/adr/0005-specific-identification-cost-basis.md)
- [ADR-006: Asset Model Split](docs/adr/0006-asset-model-and-family-split.md)
- [ADR-007: Currency Scale and Rounding Policy](docs/adr/0007-currency-scale-and-rounding-policy.md)
- [ADR-008: Quantity and Percentage Value Objects](docs/adr/0008-quantity-and-percentage-value-objects.md)
- [ADR-009: Pure Domain Model with Separate JPA Persistence](docs/adr/0009-domain-persistence-separation.md)
- [ADR-010: Module Package Structure and Shared Kernel](docs/adr/0010-module-package-structure-and-shared-kernel.md)
- [ADR-011: Exception Strategy](docs/adr/0011-exception-strategy.md)
- [ADR-012: Asset Identity via ISIN](docs/adr/0012-asset-identity-via-isin.md)
- [ADR-013: Portfolio Ledger Persistence](docs/adr/0013-portfolio-ledger-persistence.md)
- [ADR-014: What a Read Use Case Returns](docs/adr/0014-what-a-read-use-case-returns.md)

## Tech Stack

- Language: Java 21
- Framework: Spring Boot 3, Spring Modulith
- Persistence: PostgreSQL, Hibernate/Spring Data JPA, Flyway
- Mapping: hand-written, no mapping library ([ADR-009](docs/adr/0009-domain-persistence-separation.md))
- Testing: JUnit 5, AssertJ, Mockito, Testcontainers

## Getting Started

You need JDK 21 and Docker (tests and dev-time runs use Testcontainers).
The Maven Wrapper handles the rest.

The backend lives in `backend/`; run the commands below from that folder.

The project is built domain-first and test-first. The test suite is currently
the best way to see it work:

```
cd backend
./mvnw test
```

Start the application with a throwaway PostgreSQL container (Spring Boot
dev-time Testcontainers support):

```
./mvnw spring-boot:test-run
```

The REST endpoints create a broker account (`POST /api/broker-accounts`),
create a portfolio (`POST /api/portfolios`), record a deposit
(`POST /api/portfolios/{id}/deposits`) and record a buy
(`POST /api/portfolios/{id}/buys`). On the read side,
`GET /api/broker-accounts/{id}` returns a broker account with its cash
balance, `GET /api/portfolios/{id}` returns a portfolio with its trading
balance, and `GET /api/portfolios/{id}/transactions` lists its deposits and
buys in ledger order (one of them: `.../transactions/{transactionId}`).
Holdings cannot be read yet (see Status and Known limitations below).

### Code style

Formatting is enforced by [Spotless](https://github.com/diffplug/spotless), bound to Maven's
`validate` phase, so a formatting violation fails the build before compilation, locally and in CI.

```bash
./mvnw spotless:apply    # fix violations
./mvnw spotless:check    # report them
```

Rules are deliberately surgical: import order, unused-import removal, trailing whitespace, and
a final newline. No full formatter is applied, so the history stays readable.
Spotless runs from `backend/` and checks only what lives there.

## Status

Work in progress (v1), built in vertical slices:

- [x] Domain model and ADRs
- [x] Core value objects: Money, Quantity, Percentage, AssetId (ISIN)
- [x] Portfolio aggregate: deposits and buys, test-driven
- [x] Brokerage aggregate and fee computation
- [x] Record-buy use case: application-service orchestration across Portfolio and Brokerage
- [ ] Sells with acquisition-selection strategies (FIFO, LIFO, manual, ...)
- [ ] Dividends with per-lot attribution
- [x] Persistence: Flyway-owned schema, Hibernate validate-only, JPA adapter for BrokerAccount with optimistic locking (Testcontainers round-trip and concurrency tests)
- [x] Brokerage published API implemented: fee computation and cash flow run through the JPA adapter in one transaction, with an in-memory port implementation that keeps the use-case tests honest
- [x] Brokerage inbound side: create a broker account over REST (`CreateBrokerAccountControllerTest`)
- [ ] Brokerage inbound side: rename a broker account, update the fee structure
- [x] Persistence: JPA adapter for Portfolio with a single-table ledger and schema-level checks per transaction type ([ADR-013](docs/adr/0013-portfolio-ledger-persistence.md); `PortfolioPersistenceAdapterTest`, `PortfolioOptimisticLockingTest`)
- [x] Transactional use-case wiring: record-buy as one transaction across Portfolio and Brokerage, with a rollback integration test ([ADR-003](docs/adr/0003-cross-aggregate-cash-invariant.md); `RecordBuyServiceTransactionTest`)
- [x] REST: record a buy, errors as ProblemDetail ([ADR-011](docs/adr/0011-exception-strategy.md); `RecordBuyControllerTest`)
- [x] REST: create a portfolio, an unknown broker account answered with 422 ([ADR-011](docs/adr/0011-exception-strategy.md); `CreatePortfolioControllerTest`)
- [x] REST: record a deposit, money in requests as whole rupiah (`RecordDepositControllerTest`)
- [x] REST: read a broker account, `Location` built from the GET mapping (`GetBrokerAccountControllerTest`)
- [x] REST: read a portfolio, `Location` for a new portfolio built from the GET mapping (`GetPortfolioControllerTest`)
- [x] REST: read a single transaction, `Location` for a recorded buy and deposit built from the GET mapping ([ADR-014](docs/adr/0014-what-a-read-use-case-returns.md); `GetTransactionControllerTest`)
- [x] REST: list the transactions of a portfolio in ledger order, an empty portfolio answered with an empty list (`ListTransactionsControllerTest`)
- [x] End-to-end over HTTP: a buy against real Tomcat and Postgres keeps trading balance and cash balance in step, a rejected buy changes nothing (RecordBuyEndToEndTest)
- [ ] REST: read the holdings of a portfolio
- [ ] Minimal web UI

## Known limitations

- Reading or changing a portfolio loads its whole ledger, every transaction and acquisition. With one user and a few hundred entries a year that takes milliseconds. If loading gets measurably slow, the aggregate loads without its history and the ledger is read through a separate query. The schema stays the same.
- A retried `POST` records the buy twice. Fix when a second client or automatic retries appear: an `Idempotency-Key` header or client-generated ids.
- `quantityKind` is sent by the client until the Asset Catalog can supply it.
- Server errors (500) use Spring Boot's default error body, not `ProblemDetail`.
- Validation messages are Hibernate Validator's defaults. They follow `Accept-Language`, and some are hard to read (`@Digits`). Fix when a UI shows them: stable codes, translated by the UI.
