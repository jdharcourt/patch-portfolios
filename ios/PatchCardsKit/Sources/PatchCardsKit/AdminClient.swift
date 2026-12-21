import Foundation

/// The admin endpoints the programmer needs. `AdminClient` talks to the real
/// site; tests and the simulator demo use stand-ins.
public protocol CardService: Sendable {
  func lease(count: Int) async throws -> [CardLink]
  func confirmWritten(_ card: CardLink) async throws
  func release(_ cards: [CardLink]) async throws
}

public struct AdminSession: Codable, Equatable, Sendable {
  public let site: URL
  public let token: String
  /// The origin written into card links, such as https://www.joinpatch.org.
  public let linkOrigin: String
  public let expiresAt: Date

  public init(site: URL, token: String, linkOrigin: String, expiresAt: Date) {
    self.site = site
    self.token = token
    self.linkOrigin = linkOrigin
    self.expiresAt = expiresAt
  }
}

public enum AdminError: LocalizedError, Equatable, Sendable {
  case invalidSite
  case signedOut
  /// The card's link was replaced on the server, so the physical card is dead.
  case linkReplaced(String)
  case offline
  case server(String)

  public var errorDescription: String? {
    switch self {
    case .invalidSite:
      "Enter the admin site's address, such as patch-portfolios.vercel.app."
    case .signedOut: "Your session ended. Sign in again."
    case .linkReplaced(let message), .server(let message): message
    case .offline: "Can't reach the admin site. Check your connection."
    }
  }
}

public typealias Transport = @Sendable (URLRequest) async throws -> (Data, URLResponse)

public struct AdminClient: CardService {
  public static let defaultSite = "patch-portfolios.vercel.app"
  public static let liveTransport: Transport = { try await URLSession.shared.data(for: $0) }

  public let session: AdminSession
  private let transport: Transport

  public init(session: AdminSession, transport: @escaping Transport = liveTransport) {
    self.session = session
    self.transport = transport
  }

  /// Turns what the user typed into the site's origin. HTTPS only, except
  /// localhost for development.
  public static func siteURL(from text: String) throws -> URL {
    var value = text.trimmingCharacters(in: .whitespacesAndNewlines)
    if !value.contains("://") { value = "https://\(value)" }
    guard let parsed = URLComponents(string: value), let host = parsed.host, !host.isEmpty,
      parsed.user == nil, parsed.password == nil
    else { throw AdminError.invalidSite }
    let local = ["localhost", "127.0.0.1"].contains(host)
    guard parsed.scheme == "https" || (parsed.scheme == "http" && local) else {
      throw AdminError.invalidSite
    }
    var origin = URLComponents()
    origin.scheme = parsed.scheme
    origin.host = host
    origin.port = parsed.port
    guard let url = origin.url else { throw AdminError.invalidSite }
    return url
  }

  public static func signIn(
    site: URL, password: String, now: Date = .now, transport: @escaping Transport = liveTransport
  ) async throws -> AdminSession {
    struct Reply: Decodable {
      let token: String
      let expiresInSeconds: Double
      let linkOrigin: String
    }
    let data = try await send(
      transport, site: site, path: "login", token: nil, body: ["password": password])
    let reply = try decode(Reply.self, data)
    return AdminSession(
      site: site, token: reply.token, linkOrigin: reply.linkOrigin,
      expiresAt: now.addingTimeInterval(reply.expiresInSeconds))
  }

  public func lease(count: Int) async throws -> [CardLink] {
    struct Reply: Decodable { let cards: [CardLink] }
    return try Self.decode(Reply.self, try await post("lease", ["count": count])).cards
  }

  public func confirmWritten(_ card: CardLink) async throws {
    _ = try await post("written", ["id": card.id, "key": card.key])
  }

  public func release(_ cards: [CardLink]) async throws {
    guard !cards.isEmpty else { return }
    _ = try await post("release", ["cards": cards.map { ["id": $0.id, "key": $0.key] }])
  }

  public func signOut() async throws {
    _ = try await post("logout", [String: String]())
  }

  private func post(_ path: String, _ body: Any) async throws -> Data {
    try await Self.send(
      transport, site: session.site, path: path, token: session.token, body: body)
  }

  private static func send(
    _ transport: Transport, site: URL, path: String, token: String?, body: Any
  ) async throws -> Data {
    var request = URLRequest(url: site.appending(path: "admin/api/device/\(path)"))
    request.httpMethod = "POST"
    request.timeoutInterval = 20
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
    request.httpBody = try JSONSerialization.data(withJSONObject: body)
    let data: Data
    let response: URLResponse
    do {
      (data, response) = try await transport(request)
    } catch is URLError {
      throw AdminError.offline
    }
    let status = (response as? HTTPURLResponse)?.statusCode ?? 0
    if (200..<300).contains(status) { return data }
    let message =
      (try? JSONDecoder().decode([String: String].self, from: data))?["error"]
      ?? "The admin site returned an error (\(status))."
    switch status {
    case 401 where token != nil: throw AdminError.signedOut
    case 409: throw AdminError.linkReplaced(message)
    default: throw AdminError.server(message)
    }
  }

  private static func decode<T: Decodable>(_ type: T.Type, _ data: Data) throws -> T {
    do {
      return try JSONDecoder().decode(type, from: data)
    } catch {
      throw AdminError.server("The admin site sent an unexpected reply. Is this the right address?")
    }
  }
}
