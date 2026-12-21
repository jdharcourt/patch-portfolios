import Foundation
import Testing

@testable import PatchCardsKit

/// A scripted admin site: records requests and replies with canned responses.
final class FakeSite: @unchecked Sendable {
  private let lock = NSLock()
  private var _requests: [URLRequest] = []
  var reply: @Sendable (URLRequest) throws -> (Int, String) = { _ in (200, "{}") }

  var requests: [URLRequest] { lock.withLock { _requests } }

  var transport: Transport {
    { request in
      self.lock.withLock { self._requests.append(request) }
      let (status, body) = try self.reply(request)
      let response = HTTPURLResponse(
        url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!
      return (Data(body.utf8), response)
    }
  }
}

func body(_ request: URLRequest) -> [String: Any] {
  (try? JSONSerialization.jsonObject(with: request.httpBody ?? Data())) as? [String: Any] ?? [:]
}

let site = URL(string: "https://patch-portfolios.vercel.app")!
let session = AdminSession(
  site: site, token: "device-token-abcdefghijklmnop", linkOrigin: "https://www.joinpatch.org",
  expiresAt: .distantFuture)

@Suite struct AdminClientTests {
  @Test func siteAddressesAreNormalisedToAnHTTPSOrigin() throws {
    #expect(
      try AdminClient.siteURL(from: " patch-portfolios.vercel.app/admin ").absoluteString
        == "https://patch-portfolios.vercel.app")
    #expect(
      try AdminClient.siteURL(from: "http://localhost:3000/x").absoluteString
        == "http://localhost:3000")
    #expect(throws: AdminError.invalidSite) { try AdminClient.siteURL(from: "http://example.com") }
    #expect(throws: AdminError.invalidSite) { try AdminClient.siteURL(from: "") }
    #expect(throws: AdminError.invalidSite) {
      try AdminClient.siteURL(from: "https://user:pw@example.com")
    }
  }

  @Test func signInPostsThePasswordWithoutAToken() async throws {
    let fake = FakeSite()
    fake.reply = { _ in
      (200, #"{"token":"t0123456789abcdefghijk","expiresInSeconds":3600,"linkOrigin":"https://www.joinpatch.org"}"#)
    }
    let start = Date(timeIntervalSince1970: 1000)
    let result = try await AdminClient.signIn(
      site: site, password: "secret", now: start, transport: fake.transport)
    #expect(result.token == "t0123456789abcdefghijk")
    #expect(result.expiresAt == start.addingTimeInterval(3600))
    #expect(result.linkOrigin == "https://www.joinpatch.org")
    let request = try #require(fake.requests.first)
    #expect(request.url?.absoluteString == "\(site)/admin/api/device/login")
    #expect(request.httpMethod == "POST")
    #expect(request.value(forHTTPHeaderField: "Content-Type") == "application/json")
    #expect(request.value(forHTTPHeaderField: "Authorization") == nil)
    #expect(body(request)["password"] as? String == "secret")
  }

  @Test func aWrongPasswordShowsTheServersMessage() async {
    let fake = FakeSite()
    fake.reply = { _ in (401, #"{"error":"That password isn't right."}"#) }
    await #expect(throws: AdminError.server("That password isn't right.")) {
      try await AdminClient.signIn(site: site, password: "x", transport: fake.transport)
    }
  }

  @Test func leasingSendsTheDeviceTokenAndParsesCards() async throws {
    let fake = FakeSite()
    fake.reply = { _ in
      (200, #"{"cards":[{"id":"000007","key":"k7","url":"https://www.joinpatch.org/nfc/000007/k7"}]}"#)
    }
    let cards = try await AdminClient(session: session, transport: fake.transport).lease(count: 5)
    #expect(cards.map(\.id) == ["000007"])
    #expect(cards[0].url.absoluteString == "https://www.joinpatch.org/nfc/000007/k7")
    let request = try #require(fake.requests.first)
    #expect(request.url?.path() == "/admin/api/device/lease")
    #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer \(session.token)")
    #expect(body(request)["count"] as? Int == 5)
  }

  @Test func errorsMapToWhatTheAppMustDo() async {
    let fake = FakeSite()
    let client = AdminClient(session: session, transport: fake.transport)
    let card = CardLink(id: "000001", key: "k", url: URL(string: "https://x/nfc/000001/k")!)
    fake.reply = { _ in (401, #"{"error":"Sign in again."}"#) }
    await #expect(throws: AdminError.signedOut) { try await client.confirmWritten(card) }
    fake.reply = { _ in (409, #"{"error":"Rewrite this card."}"#) }
    await #expect(throws: AdminError.linkReplaced("Rewrite this card.")) {
      try await client.confirmWritten(card)
    }
    fake.reply = { _ in throw URLError(.notConnectedToInternet) }
    await #expect(throws: AdminError.offline) { try await client.confirmWritten(card) }
    fake.reply = { _ in (200, "<html>") }
    await #expect(throws: AdminError.self) { try await client.lease(count: 1) }
  }

  @Test func releasingSendsEachCardsKey() async throws {
    let fake = FakeSite()
    let client = AdminClient(session: session, transport: fake.transport)
    try await client.release([])
    #expect(fake.requests.isEmpty)
    let card = CardLink(id: "000002", key: "k2", url: URL(string: "https://x/nfc/000002/k2")!)
    try await client.release([card])
    let sent = body(try #require(fake.requests.first))["cards"] as? [[String: String]]
    #expect(sent == [["id": "000002", "key": "k2"]])
  }
}

@Suite struct TagContentTests {
  @Test func recognisesPatchCardLinksOnAnyHost() {
    let url = URL(string: "https://www.joinpatch.org/nfc/000042/AbC_d-9")!
    #expect(TagContent(urls: [url], hasRecords: true) == .patchCard(id: "000042", key: "AbC_d-9"))
    let bare = URL(string: "https://old.example/nfc/123456789/")!
    #expect(TagContent(urls: [bare], hasRecords: true) == .patchCard(id: "123456789", key: nil))
  }

  @Test func otherDataIsNotAPatchCard() {
    #expect(TagContent(urls: [], hasRecords: false) == .empty)
    #expect(TagContent(urls: [], hasRecords: true) == .other)
    for text in [
      "https://shop.example/", "https://x/nfc/12345", "https://x/nfc/000001/a/b",
      "https://x/profile/000001",
    ] {
      #expect(TagContent(urls: [URL(string: text)!], hasRecords: true) == .other)
    }
  }

  @Test func masksTheSecretKey() {
    let card = CardLink(
      id: "000042", key: "secret", url: URL(string: "https://www.joinpatch.org/nfc/000042/secret")!)
    #expect(card.maskedURL == "www.joinpatch.org/nfc/000042/••••••")
  }
}

/// A demo service whose confirmations can be made to fail.
actor FlakyService: CardService {
  let inner = DemoCardService(firstNumber: 1)
  var confirmError: AdminError?
  var leases = 0

  func failConfirmations(with error: AdminError?) { confirmError = error }
  func lease(count: Int) async throws -> [CardLink] {
    leases += 1
    return try await inner.lease(count: count)
  }
  func confirmWritten(_ card: CardLink) async throws {
    if let confirmError { throw confirmError }
    try await inner.confirmWritten(card)
  }
  func release(_ cards: [CardLink]) async throws { try await inner.release(cards) }
}

@MainActor
func settle(_ condition: () async -> Bool) async {
  for _ in 0..<200 {
    if await condition() { return }
    try? await Task.sleep(for: .milliseconds(5))
  }
}

@MainActor @Suite struct CardProgrammerTests {
  @Test func blankCardsGetTheNextNumbersInOrderWithoutTouchingTheScreen() async throws {
    let service = DemoCardService(firstNumber: 1)
    let programmer = CardProgrammer(service: service, store: MemoryPendingStore())
    await programmer.start()
    #expect(programmer.next?.id == "000001")
    var written: [String] = []
    for _ in 0..<7 {
      guard case .write(let card) = try await programmer.decide(for: .empty) else {
        Issue.record("expected a write")
        return
      }
      programmer.didWrite(card)
      written.append(card.id)
    }
    #expect(written == (1...7).map { String(format: "%06d", $0) })
    await settle { await service.written.count == 7 }
    #expect(await service.written.sorted() == written)
    #expect(programmer.writtenCount == 7)
    #expect(programmer.entries.first?.id == "000007")
  }

  @Test func programmedCardsAreNeverOverwritten() async throws {
    let programmer = CardProgrammer(
      service: DemoCardService(firstNumber: 1), store: MemoryPendingStore())
    guard case .write(let first) = try await programmer.decide(for: .other) else {
      Issue.record("factory data should be overwritten")
      return
    }
    programmer.didWrite(first)
    // The same card is still on the phone when polling restarts.
    #expect(
      try await programmer.decide(for: .patchCard(id: first.id, key: first.key))
        == .alreadyProgrammed(id: first.id, justWritten: true))
    #expect(
      try await programmer.decide(for: .patchCard(id: "000900", key: "x"))
        == .alreadyProgrammed(id: "000900", justWritten: false))
    // A tag that already carries the next link (a write that went through but reported an error).
    let next = try #require(programmer.next)
    #expect(
      try await programmer.decide(for: .patchCard(id: next.id, key: next.key))
        == .alreadyHasLink(next))
  }

  @Test func unconfirmedWritesSurviveARestartAndAreSavedFirst() async throws {
    let service = FlakyService()
    let store = MemoryPendingStore()
    let programmer = CardProgrammer(service: service, store: store, retryDelays: [.zero])
    await service.failConfirmations(with: .offline)
    guard case .write(let card) = try await programmer.decide(for: .empty) else { return }
    programmer.didWrite(card)
    await settle { programmer.attentionCount == 1 }
    #expect(programmer.entries.first?.status == .notSaved(AdminError.offline.localizedDescription))
    #expect(store.load() == [card])

    await service.failConfirmations(with: nil)
    let relaunched = CardProgrammer(service: service, store: store)
    #expect(relaunched.entries.map(\.id) == [card.id])
    await relaunched.start()
    #expect(relaunched.entries.first?.status == .written)
    #expect(store.load().isEmpty)
    #expect(await service.inner.written == [card.id])
  }

  @Test func aReplacedLinkAsksForTheCardToBeRewritten() async throws {
    let service = FlakyService()
    let store = MemoryPendingStore()
    let programmer = CardProgrammer(service: service, store: store, retryDelays: [])
    await service.failConfirmations(with: .linkReplaced("Rewrite this card."))
    guard case .write(let card) = try await programmer.decide(for: .empty) else { return }
    programmer.didWrite(card)
    await settle { programmer.attentionCount == 1 }
    #expect(programmer.entries.first?.status == .rewrite("Rewrite this card."))
    #expect(store.load().isEmpty)
  }

  @Test func anEndedSessionAsksToSignInAndKeepsTheWrite() async throws {
    let service = FlakyService()
    let store = MemoryPendingStore()
    let programmer = CardProgrammer(service: service, store: store, retryDelays: [])
    await service.failConfirmations(with: .signedOut)
    guard case .write(let card) = try await programmer.decide(for: .empty) else { return }
    programmer.didWrite(card)
    await settle { programmer.needsSignIn }
    #expect(store.load() == [card])
  }

  @Test func oldLinksAreReturnedAndReplacedBeforeTheirLeaseRunsOut() async throws {
    final class Clock: @unchecked Sendable { var now = Date(timeIntervalSince1970: 0) }
    let clock = Clock()
    let service = FlakyService()
    let programmer = CardProgrammer(
      service: service, store: MemoryPendingStore(), now: { clock.now })
    let first = try await programmer.ensureNext()
    clock.now += 19 * 60
    #expect(try await programmer.ensureNext() == first)
    clock.now += 2 * 60
    _ = try await programmer.ensureNext()
    #expect(await service.inner.released.count == 5)
    #expect(await service.leases == 2)
  }

  @Test func finishingReturnsUnusedLinks() async throws {
    let service = DemoCardService(firstNumber: 1)
    let programmer = CardProgrammer(service: service, store: MemoryPendingStore())
    guard case .write(let card) = try await programmer.decide(for: .empty) else { return }
    programmer.didWrite(card)
    await settle { programmer.writtenCount == 1 }
    await programmer.finish()
    #expect(programmer.queue.isEmpty)
    #expect(await service.released == ["000002", "000003", "000004", "000005"])
  }
}
