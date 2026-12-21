import Foundation
import PatchCardsKit
import Security

/// Keeps the device session and unconfirmed writes (which contain secret setup
/// links) in the Keychain, available only on this iPhone while it's unlocked.
enum Keychain {
  private static let service = "org.joinpatch.cards"

  static func data(_ account: String) -> Data? {
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account,
      kSecReturnData as String: true,
    ]
    var result: AnyObject?
    guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess else { return nil }
    return result as? Data
  }

  static func set(_ data: Data?, _ account: String) {
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account,
    ]
    SecItemDelete(query as CFDictionary)
    guard let data else { return }
    var item = query
    item[kSecValueData as String] = data
    item[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
    SecItemAdd(item as CFDictionary, nil)
  }

  static func value<T: Decodable>(_ type: T.Type, _ account: String) -> T? {
    data(account).flatMap { try? JSONDecoder().decode(type, from: $0) }
  }

  static func setValue<T: Encodable>(_ value: T?, _ account: String) {
    set(value.flatMap { try? JSONEncoder().encode($0) }, account)
  }
}

struct KeychainPendingStore: PendingWritesStore {
  func load() -> [CardLink] { Keychain.value([CardLink].self, "pending-writes") ?? [] }
  func save(_ cards: [CardLink]) { Keychain.setValue(cards.isEmpty ? nil : cards, "pending-writes") }
}
