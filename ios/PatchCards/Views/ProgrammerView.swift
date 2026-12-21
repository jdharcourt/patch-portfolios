import PatchCardsKit
import SwiftUI

struct ProgrammerView: View {
  @Environment(AppModel.self) private var model
  let programmer: CardProgrammer
  let session: AdminSession
  @State private var confirmSignOut = false

  private var writer: CardWriter { model.writer }

  var body: some View {
    VStack(spacing: 0) {
      PatchHeader {
        Button("Sign out") { confirmSignOut = true }
          .font(.patchMono(13, relativeTo: .footnote))
          .foregroundStyle(Color.patchInk)
          .frame(minHeight: 44)
      }
      ScrollView {
        VStack(alignment: .leading, spacing: 0) {
          hero
          VStack(alignment: .leading, spacing: 18) {
            messages
            stats
            log
            Text("Links use \(session.linkOrigin.replacingOccurrences(of: "https://", with: "")). Signed in to \(model.isDemo ? "the demo" : session.site.host() ?? "").")
              .font(.footnote)
              .foregroundStyle(Color.patchMuted)
          }
          .padding(20)
        }
      }
    }
    .background(Color.patchPaper)
    .confirmationDialog("Sign out?", isPresented: $confirmSignOut, titleVisibility: .visible) {
      Button("Sign out", role: .destructive) { Task { await model.signOut() } }
    } message: {
      Text("Links you haven't written yet are given back, so the next cards keep their numbers in order.")
    }
  }

  private var hero: some View {
    Blueprint(reference: "DWG-\(programmer.next?.id ?? "------") — PATCH CARDS") {
      VStack(alignment: .leading, spacing: 10) {
        Eyebrow(text: writer.isRunning ? "+ Tapping / Next card" : "+ Next card", color: .patchYellow)
        (Text(programmer.next?.id ?? "······") + Text(".").foregroundStyle(Color.patchYellow))
          .font(.patchSerif(64))
          .monospacedDigit()
          .tracking(-1)
          .contentTransition(.numericText())
          .animation(.snappy, value: programmer.next?.id)
          .accessibilityLabel("Next card \(programmer.next?.id ?? "loading")")
        Text(programmer.next?.maskedURL ?? "Loading the next link…")
          .font(.patchMono(12))
          .foregroundStyle(.white.opacity(0.85))
          .lineLimit(1)
          .minimumScaleFactor(0.7)
        HStack(spacing: 8) {
          Circle().fill(writer.isRunning ? Color.patchYellow : .white.opacity(0.6))
            .frame(width: 6, height: 6)
            .padding(3)
            .background(Circle().fill(Color.patchYellow.opacity(writer.isRunning ? 0.15 : 0)))
          Text(writer.isRunning ? "Hold each blank card near the top of your iPhone." : "Ready when you are.")
            .font(.footnote)
            .foregroundStyle(.white.opacity(0.92))
        }
        .padding(.top, 4)
        startButton.padding(.top, 14)
        #if targetEnvironment(simulator)
          Button("Simulate a card tap") { Task { await writer.simulateTap(with: programmer) } }
            .buttonStyle(PatchButtonStyle(kind: .onBlueprint))
            .disabled(programmer.next == nil)
        #endif
      }
    }
  }

  private var startButton: some View {
    Button {
      if writer.isRunning { writer.stop() } else { writer.start(with: programmer) }
    } label: {
      Label(
        writer.isRunning ? "Stop tapping" : "Start tapping",
        systemImage: writer.isRunning ? "stop.fill" : "wave.3.right")
    }
    .buttonStyle(PatchButtonStyle())
    .disabled(!writer.isRunning && programmer.next == nil)
  }

  @ViewBuilder private var messages: some View {
    if programmer.needsSignIn {
      VStack(alignment: .leading, spacing: 12) {
        Feedback(text: "Your session ended. Sign in again; cards already written will be saved then.")
        Button("Sign in again") { Task { await model.signOut() } }
          .buttonStyle(PatchButtonStyle(kind: .secondary))
      }
    } else if let reason = writer.stopReason {
      Feedback(text: reason)
    } else if let error = programmer.loadError {
      VStack(alignment: .leading, spacing: 12) {
        Feedback(text: error)
        Button("Try again") { Task { await programmer.start() } }
          .buttonStyle(PatchButtonStyle(kind: .secondary))
      }
    } else if let message = writer.lastMessage, !writer.isRunning {
      Feedback(text: message, isError: false)
    }
  }

  private var stats: some View {
    HStack(spacing: 0) {
      stat("Written", programmer.writtenCount)
      Rectangle().fill(Color.patchLine).frame(width: 1)
      stat("Saving", programmer.savingCount)
      Rectangle().fill(Color.patchLine).frame(width: 1)
      stat("Check", programmer.attentionCount, highlight: programmer.attentionCount > 0)
    }
    .frame(height: 84)
    .background(.white)
    .overlay(Rectangle().strokeBorder(Color.patchLine))
    .background(Color.patchAccent.opacity(0.04).offset(x: 4, y: 4))
  }

  private func stat(_ label: String, _ value: Int, highlight: Bool = false) -> some View {
    VStack(spacing: 4) {
      Text("\(value)")
        .font(.patchSerif(30, relativeTo: .title))
        .foregroundStyle(highlight ? Color(hex: 0xA3261B) : Color.patchInk)
        .contentTransition(.numericText())
      Eyebrow(text: label)
    }
    .frame(maxWidth: .infinity)
    .accessibilityElement(children: .combine)
  }

  private var log: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack {
        Text("This session").font(.patchSerif(22, relativeTo: .title3)).foregroundStyle(Color.patchInk)
        Spacer()
        if programmer.entries.contains(where: { if case .notSaved = $0.status { true } else { false } }) {
          Button("Retry saving") { Task { await programmer.saveUnsaved() } }
            .font(.system(size: 13, weight: .semibold))
        }
      }
      .padding(.bottom, 12)
      if programmer.entries.isEmpty {
        Text("Cards you write appear here. Each is saved to the admin page as it's written.")
          .font(.footnote)
          .foregroundStyle(Color.patchMuted)
      }
      ForEach(programmer.entries) { entry in
        row(entry)
        if entry.id != programmer.entries.last?.id {
          Rectangle().fill(Color.patchLine).frame(height: 1)
        }
      }
    }
    .patchPanel()
  }

  private func row(_ entry: CardProgrammer.Entry) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      HStack {
        Text(entry.card.id).font(.patchMono(16, relativeTo: .body)).foregroundStyle(Color.patchInk)
        Text(entry.date, style: .time).font(.footnote).foregroundStyle(Color.patchMuted)
        Spacer()
        switch entry.status {
        case .saving: StatusBadge(text: "Saving", kind: .waiting)
        case .written: StatusBadge(text: "Written", kind: .written)
        case .notSaved: StatusBadge(text: "Not saved", kind: .waiting)
        case .rewrite: StatusBadge(text: "Rewrite", kind: .problem)
        }
      }
      switch entry.status {
      case .notSaved(let message), .rewrite(let message):
        Text(message).font(.footnote).foregroundStyle(Color.patchMuted)
      default: EmptyView()
      }
    }
    .padding(.vertical, 12)
    .accessibilityElement(children: .combine)
  }
}
