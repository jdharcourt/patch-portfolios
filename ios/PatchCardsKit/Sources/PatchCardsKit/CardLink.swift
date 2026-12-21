import Foundation

/// A card's setup link, as written to its NFC tag: `<origin>/nfc/<number>/<key>`.
public struct CardLink: Codable, Hashable, Identifiable, Sendable {
  /// The card number, such as "000042".
  public let id: String
  public let key: String
  public let url: URL

  public init(id: String, key: String, url: URL) {
    self.id = id
    self.key = key
    self.url = url
  }

  /// The link with its secret key hidden, for showing on screen.
  public var maskedURL: String {
    let host = url.host() ?? ""
    return "\(host)/nfc/\(id)/••••••"
  }
}

/// What a tapped tag already holds.
public enum TagContent: Equatable, Sendable {
  case empty
  /// Data that isn't a Patch card link, such as a factory test URL.
  case other
  case patchCard(id: String, key: String?)

  /// Classifies a tag from the URLs in its NDEF records. Any host counts, so
  /// cards written for an older origin are still recognised.
  public init(urls: [URL], hasRecords: Bool) {
    let path = /^\/nfc\/(\d{6,9})(?:\/([A-Za-z0-9_-]+))?\/?$/
    for url in urls {
      if let match = url.path(percentEncoded: true).wholeMatch(of: path) {
        self = .patchCard(id: String(match.1), key: match.2.map(String.init))
        return
      }
    }
    self = hasRecords ? .other : .empty
  }
}
