import Foundation
import Observation

/// Remembers cards that were written but not yet confirmed to the server, so a
/// crash or lost connection can't leave a written card looking unused (the
/// server would eventually hand its number out again with a new link).
public protocol PendingWritesStore: Sendable {
  func load() -> [CardLink]
  func save(_ cards: [CardLink])
}

/// Decides what each tapped card gets and keeps the next links ready, so cards
/// can be tapped one after another without touching the screen.
@MainActor @Observable
public final class CardProgrammer {
  public enum Status: Equatable, Sendable {
    case saving
    case written
    /// Written to the card but not yet recorded on the server; retried later.
    case notSaved(String)
    /// The card holds a link that no longer works and must be written again.
    case rewrite(String)
  }

  public struct Entry: Identifiable, Equatable, Sendable {
    public let card: CardLink
    public var status: Status
    public let date: Date
    public var id: String { card.id }
  }

  public enum Action: Equatable, Sendable {
    case write(CardLink)
    /// The tag already carries this exact link (an earlier write went through).
    case alreadyHasLink(CardLink)
    /// The tag is a programmed Patch card; it is never overwritten.
    case alreadyProgrammed(id: String, justWritten: Bool)
  }

  static let batchSize = 5
  static let minimumAhead = 2
  /// Server leases last 30 minutes; refresh well before then.
  static let leaseRefresh: TimeInterval = 20 * 60

  public private(set) var queue: [CardLink] = []
  /// Newest first.
  public private(set) var entries: [Entry] = []
  public private(set) var needsSignIn = false
  public private(set) var loadError: String?

  public var next: CardLink? { queue.first }
  public var writtenCount: Int { entries.filter { $0.status == .written }.count }
  public var savingCount: Int { entries.filter { $0.status == .saving }.count }
  public var attentionCount: Int {
    entries.filter {
      if case .written = $0.status { return false }
      if case .saving = $0.status { return false }
      return true
    }.count
  }

  private let service: CardService
  private let store: PendingWritesStore
  private let now: @Sendable () -> Date
  private let retryDelays: [Duration]
  private var pending: [CardLink]
  private var leasedAt: Date?
  private var refill: Task<Void, Error>?

  public init(
    service: CardService,
    store: PendingWritesStore,
    now: @escaping @Sendable () -> Date = { .now },
    retryDelays: [Duration] = [.seconds(1), .seconds(3), .seconds(8)]
  ) {
    self.service = service
    self.store = store
    self.now = now
    self.retryDelays = retryDelays
    pending = store.load()
    entries = pending.reversed().map { Entry(card: $0, status: .saving, date: now()) }
  }

  /// Saves any writes left over from last time, then loads the next links.
  public func start() async {
    await saveUnsaved()
    do {
      try await ensureNext()
      loadError = nil
    } catch {
      note(error)
    }
  }

  /// The link the next blank card will get, loading more if needed.
  @discardableResult
  public func ensureNext() async throws -> CardLink {
    if let leasedAt, now().timeIntervalSince(leasedAt) > Self.leaseRefresh, !queue.isEmpty {
      let stale = queue
      queue = []
      try? await service.release(stale)
    }
    if queue.isEmpty { try await loadMore() }
    guard let card = queue.first else { throw AdminError.server("No card links were returned.") }
    return card
  }

  public func decide(for content: TagContent) async throws -> Action {
    switch content {
    case .patchCard(let id, let key):
      if let current = queue.first, current.id == id, current.key == key {
        return .alreadyHasLink(current)
      }
      return .alreadyProgrammed(id: id, justWritten: entries.contains { $0.id == id })
    case .empty, .other:
      return .write(try await ensureNext())
    }
  }

  /// Call once `card`'s link is on a tag. Records it and moves to the next link.
  public func didWrite(_ card: CardLink) {
    queue.removeAll { $0.id == card.id }
    if !entries.contains(where: { $0.id == card.id }) {
      entries.insert(Entry(card: card, status: .saving, date: now()), at: 0)
      pending.append(card)
      store.save(pending)
    }
    Task { await confirm(card) }
    if queue.count < Self.minimumAhead { Task { try? await loadMore() } }
  }

  public func saveUnsaved() async {
    for card in pending { await confirm(card) }
  }

  /// Returns unused links so the server gives those numbers out next time.
  public func finish() async {
    refill?.cancel()
    let unused = queue
    queue = []
    leasedAt = nil
    try? await service.release(unused)
  }

  private func loadMore() async throws {
    if let refill { return try await refill.value }
    let task = Task {
      let cards = try await service.lease(count: Self.batchSize)
      if queue.isEmpty { leasedAt = now() }
      let known = Set(queue.map(\.id))
      queue += cards.filter { !known.contains($0.id) }
    }
    refill = task
    defer { refill = nil }
    do {
      try await task.value
      loadError = nil
    } catch {
      note(error)
      throw error
    }
  }

  private func confirm(_ card: CardLink) async {
    for (attempt, delay) in ([nil] + retryDelays.map(Optional.some)).enumerated() {
      if let delay { try? await Task.sleep(for: delay) }
      guard pending.contains(card) else { return }
      do {
        try await service.confirmWritten(card)
        settle(card, .written)
        return
      } catch AdminError.linkReplaced(let message) {
        settle(card, .rewrite(message))
        return
      } catch AdminError.signedOut {
        needsSignIn = true
        setStatus(card, .notSaved("Sign in again to save this card."))
        return
      } catch {
        if attempt == retryDelays.count {
          setStatus(card, .notSaved(error.localizedDescription))
        }
      }
    }
  }

  private func settle(_ card: CardLink, _ status: Status) {
    pending.removeAll { $0 == card }
    store.save(pending)
    setStatus(card, status)
  }

  private func setStatus(_ card: CardLink, _ status: Status) {
    guard let index = entries.firstIndex(where: { $0.id == card.id }) else { return }
    entries[index].status = status
  }

  private func note(_ error: Error) {
    if case AdminError.signedOut = error { needsSignIn = true }
    loadError = error.localizedDescription
  }
}

/// Keeps pending writes in memory only. For tests and the simulator demo.
public final class MemoryPendingStore: PendingWritesStore, @unchecked Sendable {
  private let lock = NSLock()
  private var cards: [CardLink]

  public init(_ cards: [CardLink] = []) { self.cards = cards }

  public func load() -> [CardLink] { lock.withLock { cards } }
  public func save(_ cards: [CardLink]) { lock.withLock { self.cards = cards } }
}
