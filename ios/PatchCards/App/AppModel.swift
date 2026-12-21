import Foundation
import Observation
import PatchCardsKit

@MainActor @Observable
final class AppModel {
  private(set) var session: AdminSession?
  private(set) var programmer: CardProgrammer?
  private(set) var isDemo = false
  let writer = CardWriter()

  var lastSite: String {
    get { UserDefaults.standard.string(forKey: "site") ?? AdminClient.defaultSite }
    set { UserDefaults.standard.set(newValue, forKey: "site") }
  }

  init() {
    if let saved = Keychain.value(AdminSession.self, "session"), saved.expiresAt > .now {
      activate(saved)
    }
  }

  func signIn(site text: String, password: String) async throws {
    let site = try AdminClient.siteURL(from: text)
    let session = try await AdminClient.signIn(site: site, password: password)
    lastSite = site.host() ?? text
    Keychain.setValue(session, "session")
    activate(session)
  }

  /// Unused links go back to the server. Unconfirmed writes stay saved and are
  /// confirmed after the next sign-in.
  func signOut() async {
    writer.stop()
    await programmer?.finish()
    if let session, !isDemo {
      try? await AdminClient(session: session).signOut()
      Keychain.setValue(AdminSession?.none, "session")
    }
    session = nil
    programmer = nil
    isDemo = false
  }

  /// The simulator has no NFC; the demo uses made-up links and taps.
  func startDemo() {
    isDemo = true
    session = AdminSession(
      site: URL(string: "https://demo.invalid")!, token: "demo", linkOrigin: "https://www.joinpatch.org",
      expiresAt: .distantFuture)
    let programmer = CardProgrammer(service: DemoCardService(), store: MemoryPendingStore())
    self.programmer = programmer
    Task { await programmer.start() }
  }

  private func activate(_ session: AdminSession) {
    self.session = session
    let programmer = CardProgrammer(service: AdminClient(session: session), store: KeychainPendingStore())
    self.programmer = programmer
    Task { await programmer.start() }
  }
}
