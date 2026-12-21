import CoreNFC
import Observation
import PatchCardsKit
import UIKit

/// Keeps an NFC reader session open and writes the next card link to each
/// blank card tapped, so cards can be programmed one after another.
///
/// iOS ends a reader session after 60 seconds. If a card was written during
/// it, a new session starts automatically; otherwise tapping pauses.
@MainActor @Observable
final class CardWriter: NSObject {
  private(set) var isRunning = false
  private(set) var stopReason: String?
  private(set) var lastMessage: String?

  @ObservationIgnored private var session: NFCNDEFReaderSession?
  @ObservationIgnored private var programmer: CardProgrammer?
  @ObservationIgnored private var wroteThisSession = false
  @ObservationIgnored private var stopMessage: String?
  @ObservationIgnored private let haptics = UINotificationFeedbackGenerator()

  static var isAvailable: Bool { NFCNDEFReaderSession.readingAvailable }

  func start(with programmer: CardProgrammer) {
    guard session == nil else { return }
    guard Self.isAvailable else {
      stopReason = "This iPhone can't write NFC cards."
      return
    }
    self.programmer = programmer
    stopReason = nil
    stopMessage = nil
    wroteThisSession = false
    let session = NFCNDEFReaderSession(delegate: self, queue: .main, invalidateAfterFirstRead: false)
    session.alertMessage = prompt(for: programmer.next)
    self.session = session
    isRunning = true
    haptics.prepare()
    session.begin()
  }

  func stop() {
    stopMessage = ""
    session?.invalidate()
  }

  /// Runs one tap without NFC, for the simulator demo.
  func simulateTap(with programmer: CardProgrammer) async {
    do {
      if case .write(let card) = try await programmer.decide(for: .empty) {
        programmer.didWrite(card)
        lastMessage = written(card, next: try? await programmer.ensureNext())
      }
    } catch {
      lastMessage = error.localizedDescription
    }
  }

  private func prompt(for card: CardLink?) -> String {
    guard let card else { return "Hold a blank card near the top of your iPhone." }
    return "Hold blank card \(card.id) near the top of your iPhone."
  }

  private func written(_ card: CardLink, next: CardLink?) -> String {
    let then = next.map { "Next: card \($0.id). Tap it now." } ?? "Tap the next card."
    return "✓ Card \(card.id) written.\n\(then)"
  }

  private func handle(_ tag: NFCNDEFTag, in session: NFCNDEFReaderSession) async {
    guard let programmer else { return }
    do {
      try await session.connect(to: tag)
      let (status, capacity) = try await tag.queryNDEFStatus()
      guard status != .notSupported else {
        return retry(session, "This tag can't store a link. Try another card.")
      }
      let content = await read(tag)
      switch try await programmer.decide(for: content) {
      case .alreadyProgrammed(let id, let justWritten):
        let next = programmer.next.map { " Next: card \($0.id)." } ?? ""
        retry(
          session,
          justWritten
            ? "Card \(id) is done. Take it away and tap the next blank card.\(next)"
            : "That's card \(id). It's already programmed, so it wasn't changed. Use a blank card.",
          after: .seconds(1.5))
      case .alreadyHasLink(let card):
        programmer.didWrite(card)
        succeeded(card, in: session)
      case .write(let card):
        guard status == .readWrite else {
          return retry(session, "This card is locked, so it can't be written. Use another card.")
        }
        guard let record = NFCNDEFPayload.wellKnownTypeURIPayload(url: card.url) else {
          throw AdminError.server("Card \(card.id)'s link isn't valid.")
        }
        let message = NFCNDEFMessage(records: [record])
        guard message.length <= capacity else {
          return retry(session, "This card is too small for the link. Use another card.")
        }
        try await tag.writeNDEF(message)
        programmer.didWrite(card)
        succeeded(card, in: session)
      }
    } catch AdminError.signedOut {
      end(session, "Your session ended. Sign in again to get more links.")
    } catch let error as AdminError {
      end(session, error.localizedDescription)
    } catch {
      haptics.notificationOccurred(.error)
      retry(session, "Hold the card still until it's written. Try again.")
    }
  }

  private func succeeded(_ card: CardLink, in session: NFCNDEFReaderSession) {
    wroteThisSession = true
    haptics.notificationOccurred(.success)
    lastMessage = written(card, next: programmer?.next)
    session.alertMessage = lastMessage ?? ""
    session.restartPolling()
    Task {
      // Load the next link while the user reaches for the next card.
      if let next = try? await programmer?.ensureNext(), self.session === session {
        session.alertMessage = written(card, next: next)
      }
    }
  }

  private func read(_ tag: NFCNDEFTag) async -> TagContent {
    guard let message = try? await tag.readNDEF() else { return .empty }
    let records = message.records.filter { $0.typeNameFormat != .empty }
    return TagContent(urls: records.compactMap { $0.wellKnownTypeURIPayload() }, hasRecords: !records.isEmpty)
  }

  private func retry(
    _ session: NFCNDEFReaderSession, _ message: String, after delay: Duration = .seconds(0.5)
  ) {
    session.alertMessage = message
    lastMessage = message
    Task {
      try? await Task.sleep(for: delay)
      if self.session === session { session.restartPolling() }
    }
  }

  private func end(_ session: NFCNDEFReaderSession, _ message: String) {
    stopMessage = message
    session.invalidate(errorMessage: message)
  }

  private func finished(_ session: NFCNDEFReaderSession, error: Error) {
    guard self.session === session else { return }
    self.session = nil
    isRunning = false
    let code = (error as? NFCReaderError)?.code
    if let stopMessage {
      stopReason = stopMessage.isEmpty ? nil : stopMessage
    } else if code == .readerSessionInvalidationErrorUserCanceled {
      stopReason = nil
    } else if code == .readerSessionInvalidationErrorSessionTimeout, wroteThisSession,
      let programmer
    {
      // iOS limits sessions to 60 seconds; keep going while cards are being tapped.
      Task {
        try? await Task.sleep(for: .seconds(1))
        self.start(with: programmer)
      }
    } else if code == .readerSessionInvalidationErrorSessionTimeout {
      stopReason = "Paused after a minute without a card. Tap Start to carry on."
    } else {
      stopReason = error.localizedDescription
    }
  }
}

extension CardWriter: NFCNDEFReaderSessionDelegate {
  nonisolated func readerSessionDidBecomeActive(_ session: NFCNDEFReaderSession) {}

  nonisolated func readerSession(
    _ session: NFCNDEFReaderSession, didInvalidateWithError error: Error
  ) {
    MainActor.assumeIsolated { finished(session, error: error) }
  }

  nonisolated func readerSession(_ session: NFCNDEFReaderSession, didDetectNDEFs messages: [NFCNDEFMessage]) {
    // Not called: didDetect(tags:) below takes over when implemented.
  }

  nonisolated func readerSession(_ session: NFCNDEFReaderSession, didDetect tags: [NFCNDEFTag]) {
    MainActor.assumeIsolated {
      guard tags.count == 1, let tag = tags.first else {
        return retry(session, "Tap one card at a time.")
      }
      Task { await handle(tag, in: session) }
    }
  }
}
