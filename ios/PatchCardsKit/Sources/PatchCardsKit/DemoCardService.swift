import Foundation

/// An in-memory stand-in for the admin site, used by the simulator demo (the
/// simulator has no NFC) and by tests. It numbers cards like the server does.
public actor DemoCardService: CardService {
  public private(set) var written: [String] = []
  public private(set) var released: [String] = []
  private var nextNumber: Int
  private let origin: String

  public init(firstNumber: Int = 101, origin: String = "https://www.joinpatch.org") {
    nextNumber = firstNumber
    self.origin = origin
  }

  public func lease(count: Int) async throws -> [CardLink] {
    (0..<count).map { _ in
      defer { nextNumber += 1 }
      let id = String(format: "%06d", nextNumber)
      let key = String(UUID().uuidString.replacingOccurrences(of: "-", with: "").prefix(22))
      return CardLink(id: id, key: key, url: URL(string: "\(origin)/nfc/\(id)/\(key)")!)
    }
  }

  public func confirmWritten(_ card: CardLink) async throws { written.append(card.id) }

  public func release(_ cards: [CardLink]) async throws { released += cards.map(\.id) }
}
