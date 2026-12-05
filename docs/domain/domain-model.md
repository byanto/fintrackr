# Fintrackr — Domain Model v1

- **Status:** Draft
- **Date:** 2026-05-24
- **Author:** Budi Yanto

---

## 1. Purpose & scope

Fintrackr consolidates investment portfolios held across multiple Indonesian broker accounts into one platform, recording every cash and asset movement (buy, sell, dividend, deposit, withdrawal) so the owner can see aggregated holdings, per-acquisition performance, and total return including dividends.

- **Single currency:** Indonesian Rupiah (IDR). No FX in v1.
- **Single user:** personal-use; no multi-tenancy in v1.
- **Manual data entry** for v1. Importer/API integration deferred.

---

## 2. Ubiquitous Language

Terms in this section have *precise* meanings in code and conversation. Use them consistently.

| Term                               | Definition                                                                                                                                                                                                            |
|------------------------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Broker Account**                 | A regulated account with an Indonesian brokerage (e.g., Stockbit, Mandiri Sekuritas). Holds exactly one RDN.                                                                                                          |
| **RDN**                            | *Rekening Dana Nasabah* — the regulated cash balance at a broker, held in a partner bank under OJK rules. One per Broker Account.                                                                                     |
| **Portfolio**                      | A logical grouping of investments inside a Broker Account (e.g., "Long-Term," "Trading"). Has its own *trading balance* — an allocated slice of the broker's RDN.                                                     |
| **Trading Balance**                | Cash available within a Portfolio for new investments. Sum of all Portfolio trading balances under a Broker Account equals the Broker Account's RDN.                                                                  |
| **Asset**                          | A tradable instrument: Stock, Mutual Fund, Bond, or Savings. Lives in the Asset Catalog context. Identified by AssetId (its ISIN).                                                                                    |
| **Asset Id**                       | The stable identity of an Asset: its ISIN (ISO 6166 — 12 chars, Luhn check digit). Equality is over the ISIN alone. Format-validated in its constructor; existence-validated only at system boundary.                 |
| **Short Code**                     | An Asset's human handle, a stock's IDX ticker (e.g., AADI) or an assigned fund code. A display/lookup label on the Asset, never the identity; not guaranteed stable across vendors.                                   |
| **Acquisition**                    | One immutable record of a single Buy decision: open date, open price, open fee, initial quantity. The unit of cost-basis tracking under Specific Identification.                                                      |
| **Holding**                        | Derived/cached view of all open Acquisitions for a single Symbol within one Portfolio. Displays aggregate quantity, weighted average cost (for display only), invested value, market value, total dividends received. |
| **Transaction**                    | An event that changes Portfolio state: Buy, Sell, Dividend, Deposit, or Withdrawal. Immutable once recorded; corrections happen by reversing transactions.                                                            |
| **Sell Allocation**                | Value object inside a Sell that specifies which Acquisition is being consumed and how many shares from it. A Sell has one or more.                                                                                    |
| **Dividend Allocation**            | Value object attached to a Acquisition recording the dividend received for that Acquisition at a given cum-date.                                                                                                      |
| **Cum-date**                       | Cumulative date — the last date an investor must hold the stock to be eligible for a declared dividend.                                                                                                               |
| **Acquisition Selection Strategy** | The rule that decides which Acquisition(s) a Sell consumes: FIFO, LIFO, Highest Cost, Lowest Cost, or Manual (user-specified).                                                                                        |
| **Fee Structure**                  | The buy and sell fee rates configured at the Broker Account level. Used to compute expected fees, which the user can override.                                                                                        |
| **Cost Basis**                     | The per-lot purchase price including fees, used to compute realized P&L on sells.                                                                                                                                     |
| **Realized P&L**                   | Profit or loss locked in by a Sell, computed per consumed Acquisition: `(sellPrice × shares − allocatedSellFee) − consumedCostBasis`. The consumed cost basis is the sold shares' part of the Acquisition's cost basis, buying fee included. How that part is rounded across several partial sells of one Acquisition is decided when Sell is built.                                                                                  |
| **Per-Acquisition Total Return**   | Capital gain plus dividends received during the acquisition's holding period — the user's preferred performance metric.                                                                                               |

---

## 3. Bounded contexts

Three contexts, each with a clear responsibility.

```
                 ┌───────────────────────┐
                 │   Asset Catalog       │   reference data
                 │   (Asset Ids, Stocks, │   lifecycle: external
                 │    Mutual Funds, etc.)│   referenced by AssetId
                 └───────────▲───────────┘
                             │ AssetId lookup
                             │ (boundary validation only)
                             │
┌────────────────────────┐   │    ┌─────────────────────────────────┐
│   Brokerage            │◀──┴─── │   Portfolio Management          │
│                        │        │                                 │
│   Broker Account       │        │   Portfolio (aggregate)         │
│   RDN                  │◀───────│  Acquisitions, Sells, Dividends │
│   Fee Structure        │ fee +  │   Holdings (derived)            │
│                        │ cash   │   Trading Balance               │
└────────────────────────┘        └─────────────────────────────────┘

Dependency direction: Portfolio Management → Brokerage, through Brokerage's published API. PM's RecordBuyUseCase calls computeBuyFee + applyCashFlow in one transaction (ADR-003, as amended). Brokerage does NOT depend on Portfolio Management.
```

- **Portfolio Management** — the heart of the system. Owns Acquisitions, Sells, Dividends, Holdings, Trading Balance. Where most of the business logic lives.
- **Brokerage** — owns the BrokerAccount, the RDN, and the fee configuration. Coordinates the cross-aggregate cash invariant.
- **Asset Catalog** — reference data. Knows what symbols exist, their names, types, and (eventually) current prices. Lifecycle is *external* — driven by market data, not by user actions.

---

## 4. Portfolio Management context

### 4.1 Aggregate: `Portfolio`

The single aggregate root in this context. **All mutation goes through Portfolio's methods** (Tell, Don't Ask). Direct setters on internal entities are not exposed.

```
Portfolio (aggregate root, entity)
├─ id
├─ brokerAccountId           ← reference to Brokerage context
├─ name (e.g., "Long-Term")
├─ tradingBalance: Money     ← allocated slice of broker RDN
├─ defaultAcquisitionSelectionStrategy: AcquisitionSelectionStrategy
├─ acquisitions: List<Acquisition>           ← immutable on creation
├─ transactions: List<Transaction>  ← append-only ledger (Buy, Sell, Dividend, Deposit, Withdrawal)
└─ holdings: Map<AssetId, Holding>   ← cached, derived from open Acquisitions (per ADR-004)
```

### 4.2 Entities

#### `Acquisition` (immutable after creation)

```
Acquisition
├─ id
├─ portfolioId
├─ assetId: AssetId
├─ openDate
├─ openPrice: Money
├─ openFee: Money
├─ initialQuantity: Quantity        ← never changes
├─ remainingQuantity (derived)      ← initialQuantity − Σ SellAllocations against this Acquisition
├─ status (derived)                 ← OPEN | PARTIALLY_CLOSED | CLOSED
└─ dividendAllocations: List<DividendAllocation>
```

Created by `recordBuy`. Mutated *only* by referenced SellAllocations and DividendAllocations — the Acquisition itself is never directly edited.

#### `Transaction` (sealed hierarchy)

```java
sealed interface Transaction
    permits Buy, Sell, Dividend, Deposit, Withdrawal { }
```

| Subtype | Attributes                                                                                                        |
|---|-------------------------------------------------------------------------------------------------------------------|
| `Buy` | id, portfolioId, date, assetId, quantity, price, fee, acquisitionId (the Acquisition it opened)                   |
| `Sell` | id, portfolioId, date, assetId, price, totalQuantity, totalFee, allocations: List\<SellAllocation\>                      |
| `Dividend` | id, portfolioId, date, assetId, cumDate, paymentDate, dps (dividend per share), allocations: List\<DividendAllocation\> |
| `Deposit` | id, portfolioId, date, amount (v1: `source` dropped — deposits always originate from RDN, so it carried no information; reintroduce if a non-RDN cash source appears) |
| `Withdrawal` | id, portfolioId, date, amount, destination                                                                        |

All Transactions are immutable once recorded. Corrections are made by recording a reversing transaction, never by editing.

#### `Holding` (derived/cached aggregate view)

```
Holding (derived)
├─ portfolioId
├─ assetId
├─ totalQuantity         = Σ openAcquisitions.remainingQuantity
├─ averageCost (display) = weighted average of open acquisitions' openPrice (for display only — not the basis of accounting)
├─ totalInvested         = Σ openAcquisitions.remainingQuantity × openAcquisitions.openPrice + openFee proportion
├─ totalDividendsReceived = Σ dividendAllocations across this symbol's acquisitions
└─ openAcquisitions: List<Acquisition>
```

`Holding` is *not* an independent persisted entity in the domain sense; it is a cached aggregation of open Acquisitions for fast read. Per ADR-004, it stays in sync because all mutation goes through the `Portfolio` aggregate.

### 4.3 Value Objects

| Value Object                                                                     | Shape                                 | Validation |
|----------------------------------------------------------------------------------|---------------------------------------|---|
| `AssetId(String value)`                                                          | Typed asset identity wrapping an ISIN | 12 chars; uppercase alphanumeric; ISO-6166 Luhn check digit; malformed → `IllegalArgumentException` (ADR-011); equality over the ISIN |
| `Money(BigDecimal amount, Currency currency)`                                    | All monetary values                   | amount ≥ 0 for balances; signed for deltas; rounding mode TBD (see ADR-007) |
| `Quantity(BigDecimal value)`                                                     | Shares / units. Lives in the shared kernel: Brokerage's fee API (`computeBuyFee(quantity, price)`) is its second consumer (ADR-010 promotion rule) | value > 0 for transactions; ≥ 0 for derived state |
| `Percentage(BigDecimal rate)`                                                    | Used for fee rates                    | 0 ≤ rate ≤ 1 |
| `SellAllocation(acquisitionId, sharesSoldFromAcquisition, feeAllocated)`         | Inside `Sell`                         | sharesSoldFromAcquisition > 0; sharesSoldFromAcquisition ≤ acquisition.remainingQuantity at sell time; feeAllocated proportional |
| `DividendAllocation(cumDate, paymentDate, dps, sharesEligibleAtCumDate, amount)` | Attached to `Acquisition`             | sharesEligibleAtCumDate > 0; amount = sharesEligibleAtCumDate × dps |
| `AcquisitionSelectionStrategy`                                                   | Sealed interface                      | See below |

#### `AcquisitionSelectionStrategy` (sealed)

```java
sealed interface AcquisitionSelectionStrategy
    permits Fifo, Lifo, HighestCost, LowestCost, Manual { }

public record Fifo()                                  implements AcquisitionSelectionStrategy {}
public record Lifo()                                  implements AcquisitionSelectionStrategy {}
public record HighestCost()                           implements AcquisitionSelectionStrategy {}
public record LowestCost()                            implements AcquisitionSelectionStrategy {}
public record Manual(List<SellAllocation> allocations) implements AcquisitionSelectionStrategy {}
```

Each Portfolio has a `defaultAcquisitionSelectionStrategy`. Every `recordSell` call can optionally override it (most commonly by passing `Manual`). Exhaustive switch pattern matching enforces compile-time handling of every variant.

### 4.4 Business methods (on `Portfolio` aggregate)

All in business language. Each enforces its invariants internally before changing state.

| Method                                                             | Purpose                                                                                                                                                                                                                                                                                             |
|--------------------------------------------------------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `recordBuy(assetId, quantity, price, fee, date, today)`                   | Opens a new Acquisition; appends `Buy` to the ledger; decrements tradingBalance; **returns the cash delta moved as a *signed* `Money`, `−(quantity × price + fee)`** so the orchestrating app service applies that exact value to RDN via one `applyCashFlow` (single source of truth — no recomputation, no sign decision, no drift). Cost is computed as a single `BigDecimal` expression normalized to `Money` once (ADR-007 line 21 — no intermediate rounding). `today` is the app-service-resolved clock value used to reject future-dated buys (the aggregate stays clock-free for deterministic tests). `BuyRecorded` event + `Holding` cache deferred until `Sell` lands. |
| `recordSell(assetId, quantity, pricePerShare, fee, date, strategy)` | Resolves allocations via strategy; validates against open Acquisitions; updates referenced Acquisitions (derived state changes); updates Holding cache; increments tradingBalance; emits `SellRecorded` event                                                                                       |
| `recordDividend(assetId, dps, cumDate, paymentDate)`                | For every eligible Acquisition of `assetId`, appends a DividendAllocation; increments tradingBalance; emits `DividendReceived` event                                                                                                                                                                |
| `recordDeposit(amount, date, today)`                               | Appends a `Deposit` to the transaction ledger (source of truth), then increments the cached `tradingBalance`. `today` is the app-service-resolved clock value used to reject future-dated transactions; v1 has no `source`. Emits `DepositRecorded` |
| `recordWithdrawal(amount, date, destination)`                      | Decrements tradingBalance; emits `WithdrawalRecorded`                                                                                                                                                                                                                                               |
| `transferTo(targetPortfolioId, amount, date)`                      | Moves cash between portfolios under the same broker (preserves RDN total)                                                                                                                                                                                                                           |
| `reconstitute(id, brokerAccountId, name, tradingBalance, transactions, acquisitions)` | **Not a business method — the persistence load door.** Rebuilds an existing Portfolio from storage: original ids preserved, stored `tradingBalance` restored verbatim (never recomputed from the ledger — ADR-004 amendment), ledger and acquisitions copied defensively. Validates only structural preconditions (non-null required fields); write-time invariants are deliberately skipped so rows written under earlier rules stay loadable. Callable only from the persistence adapter (ADR-009 amendment). |

### 4.5 Domain events (deferred)

No domain events are emitted in v1: nothing consumes them yet, and the cash sync runs in one transaction (ADR-003). This is the planned set for when a consumer appears (Spring Modulith `@ApplicationModuleListener`):

- `BuyRecorded(portfolioId, acquisitionId, assetId, quantity, price, fee, date)`
- `SellRecorded(portfolioId, sellId, assetId, allocations, pricePerShare, fee, date)`
- `DividendReceived(portfolioId, assetId, allocations, paymentDate)`
- `DepositRecorded(portfolioId, amount, date)`
- `WithdrawalRecorded(portfolioId, amount, date, destination)`
- `TradingBalanceChanged(portfolioId, delta, newBalance)` ← consumed by Brokerage to sync RDN. The cash sync to BrokerAccount RDN is performed by application-service orchestration in one transaction per ADR-003, not by a domain event in v1. A `TradingBalanceChanged` integration event is deferred until a read-model consumer needs it or the modules are split into services.

---

## 5. Brokerage context

### 5.1 Aggregate: `BrokerAccount`

```
BrokerAccount (aggregate root, entity)
├─ id
├─ name (e.g., "Stockbit")
├─ rdn: Money                ← regulated cash balance
└─ feeStructure: FeeStructure
```

Brokerage holds no portfolio references. The association is unidirectional: each Portfolio holds a `brokerAccountId` (shared kernel). A `Set<PortfolioId>` here would require Brokerage to import from Portfolio Management, inverting the ADR-003 dependency direction (and failing `ApplicationModules.verify()`). Enumerating a broker's portfolios is a query on the PM side (repository lookup by `brokerAccountId`), not aggregate state — `BrokerAccount`'s own invariants (`rdn ≥ 0`, fee rates in `[0,1]`) need no portfolio knowledge.

### 5.2 Value Objects

```
FeeStructure (value object)
├─ buyRate:  Percentage   (e.g., 0.0015 for Stockbit)
└─ sellRate: Percentage   (e.g., 0.0025 for Stockbit)
```

### 5.3 Business methods

| Method | Purpose |
|---|---|
| `rename(newName)` | Renames the account. Same name rules as at creation (non-null, non-blank), enforced by one shared validation. |
| `updateFeeStructure(newStructure)` | Changes fee rates. Affects only future transactions; historical fees are preserved as recorded (no FeeStructureHistory needed). |
| `computeBuyFee(quantity, price)` / `computeSellFee(quantity, price)` | Published fee API for Portfolio Management's use-case services (§5.4). Delegates to `FeeStructure`, which composes `quantity × price × rate` as one raw expression and normalizes to `Money` once (ADR-007 — no intermediate rounding, HALF_EVEN at the boundary). Zero quantity/price yields a zero fee — pure calculation; business rejection stays in the `Portfolio` aggregate. |
| `applyCashFlow(delta)` | Applies a signed cash delta to RDN; rejects a delta that would drive RDN below zero (result must stay ≥ 0 — reaching exactly zero is legal). Invoked by Portfolio Management's use-case application service (e.g., `RecordBuyUseCase`) through Brokerage's published API, within the same database transaction (per ADR-003, as amended). Not event-driven in v1. No `date` parameter: every v1 cash flow originates from a PM transaction whose date is already validated and recorded in the PM ledger (ADR-004 — single source of truth); `BrokerAccount` keeps no ledger, so a date here would have no consumer. Reintroduce if a cash flow ever originates outside a Portfolio (unallocated broker deposit, account fees, RDN interest). |

V1 has no broker-level cash entry points (no `depositToBroker`/`withdrawFromBroker`). All cash movements enter through `Portfolio` methods (`recordDeposit`, `recordWithdrawal`, `recordBuy`, …) and reach the RDN via `applyCashFlow` inside the orchestrating application service's single transaction (ADR-003) — five transaction types, one cash-sync code path, one invariant check. Broker-level deposit/withdrawal returns if a cash flow ever exists outside a portfolio (post-v1 default-portfolio item in `backlog.md` — the same trigger that would reintroduce `date` on `applyCashFlow`).

### 5.4 Fee handling policy

- **Compute by default, allow override.** When a Buy is recorded with no explicit fee, the system computes `quantity × price × buyRate` and pre-fills it. Same for Sell (`quantity × price × sellRate`). The user may override.
- **Fee rate changes are not retroactive.** Updating `feeStructure` affects new transactions only. Historical transactions keep their recorded fees forever.

---

## 6. Asset Catalog context

Reference data. Lightweight in v1.

### 6.1 Aggregate: `Asset` (sealed hierarchy — see ADR-006)

```java
sealed interface Asset permits Stock, MutualFund {
    AssetId id();
    String name();
    String shortCode();
}
```

- **Stock** — id, name, shortCode (IDX ticker), sector, currentPrice (eventually fed by external market data), priceAsOf
- **MutualFund** — id, name, shortCode (assigned fund code), currentNAV, navAsOf

V1 implementation: small in-memory list seeded manually (Stockbit's most common Indonesian tickers). Future: external feed integration.

### 6.2 Boundary validation

Portfolio Management receives an asset reference from outside (UI, API, importer), typically a `shortCode` the user typed, or an `AssetId`; it queries Asset Catalog: *"is this Symbol known?"* If not, the operation is rejected at the boundary; Inside the Portfolio aggregate, `AssetId` existence is trusted.

---

## 7. Cross-context invariants & communication

### 7.1 The cash invariant (per ADR-003)

> `sum(brokerAccount.portfolios.tradingBalance) == brokerAccount.rdn` must always hold.

Enforced by application-service orchestration in a single database transaction (per ADR-003). A use-case application service loads the affected Portfolio and its BrokerAccount, records the transaction on the Portfolio (changing its `tradingBalance`), applies the matching cash-flow delta to the BrokerAccount's RDN, and commits both in one transaction. The cash math lives inside the aggregates; the application service only orchestrates and owns the transaction boundary. Cross-module calls go through each module's public API (enforced by Spring Modulith).

Domain events (`BuyRecorded`, `SellRecorded`, …) may be emitted as a record of what happened and consumed by read models or audit, but they do not drive the RDN sync in v1. The invariant does not depend on event delivery.
Migration to event-driven eventual consistency (transactional outbox + listener) is a future option if Brokerage and Portfolio Management are split into separate services — at which point a single ACID transaction across two databases is no longer possible, and a saga/outbox replaces the orchestrated transaction.

### 7.2 Asset existence validation

Boundary check only: Portfolio Management consults Asset Catalog when accepting a new asset reference (`shortCode`/`AssetId`) from outside. Internal references trust the data.

---

## 8. Per-aggregate invariants (consolidated)

### `Portfolio`
- `tradingBalance ≥ 0`
- Cannot record a Buy if `(quantity × price + fee) > tradingBalance` (v1 — ignore T+2 settlement)
- Cannot record a Sell with allocations whose total exceeds available open lot quantities
- For every SellAllocation: `sharesSoldFromAcquisition ≤ acquisition.remainingQuantity` at sell time
- For every SellAllocation: `sharesSoldFromAcquisition > 0`
- Sum of `sharesSoldFromAcquisition` across a Sell's allocations equals the Sell's total quantity
- All transaction dates `≤ today` (no future-dated transactions)
- All quantities `> 0`, prices `> 0`, fees `≥ 0`
- Dividend allocations only on Acquisitions where `openDate ≤ cumDate AND sharesEligibleAtCumDate > 0`
- Acquisitions are immutable after creation (only derived `remainingQuantity` and `status` change)
- At most one active Holding per AssetId per Portfolio

### `BrokerAccount`
- `rdn ≥ 0`
- `feeStructure.buyRate` and `feeStructure.sellRate` both in `[0, 1]`
- Cross-aggregate (see §7.1): `sum(portfolios.tradingBalance) == rdn`

### `Asset` (catalog)
- `AssetId` is unique within the catalog
- `shortCode` is unique within the catalog so user input resolves unambiguously

---

## 9. Tactical guidance — patterns to follow

- **Tell, Don't Ask.** Methods on aggregates use business language (`recordBuy`, not `setHoldings`). No public setters on internal entities. Callers express intent; aggregates enforce rules.
- **Primitive obsession is forbidden.** No raw `String` identifiers, no raw `BigDecimal` money, no raw `int` quantities. Every primitive concept gets a typed value object with validation in its constructor.
- **Immutability bias.** Acquisitions, transactions, value objects are immutable once created. Mutations happen by appending new events (Sells, DividendAllocations) that reference the original.
- **Boundary validation.** Validate at the edges. Trust data inside the domain.
- **Domain events are typed and module-internal** (Spring Modulith `@ApplicationModuleListener`). No string-named topics in v1.

---

## 10. Out of scope (v1) — recap

- Multi-currency / FX
- Real-time market price feeds
- Multi-user / multi-tenant
- Tax reporting
- Brokerage API integration (manual entry only)
- Mobile app (REST API + minimal web UI is enough)
- T+2 settlement timing (assume immediate cash settlement)
- Fee structure rate history (current rates apply to new transactions only)

---

## 11. Open questions / TODOs

These are deliberate parking lots. Track in `backlog.md`; revisit when implementing.

- **BigDecimal rounding mode** (HALF_UP vs HALF_EVEN / banker's rounding) — Resolved in ADR-007
- **Asset sealed hierarchy details** (exact attributes per subtype, especially Mutual Fund NAV refresh policy) — Resolved in ADR-006
- **Closed-acquisitions archival** — at what point do fully closed Acquisitions move out of the active aggregate footprint?
- **Database strategy** — single schema, schema-per-module, or database-per-module — future ADR candidate
- **Asset Catalog seeding** — manual list vs CSV vs external feed
- **Sync vs async events between modules** — start synchronous; revisit if needed

---

## 12. References

- ADR-001 — Modular monolith with Spring Modulith
- ADR-002 — Testing strategy
- ADR-003 — Cross-aggregate cash invariant
- ADR-004 — Transaction ledger as source of truth; Holding cached
- ADR-005 — Specific Identification cost basis with per-lot dividend attribution
- ADR-006 — Asset model and family split
- ADR-012 — Asset identity via ISIN
- Fintrackr Vision (`01-fintrackr-vision.md`)
- Eric Evans, *Domain-Driven Design*
- Vaughn Vernon, *Implementing Domain-Driven Design* — aggregate design chapters
