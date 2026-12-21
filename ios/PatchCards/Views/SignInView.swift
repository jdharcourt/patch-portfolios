import PatchCardsKit
import SwiftUI

struct SignInView: View {
  @Environment(AppModel.self) private var model
  @State private var site = ""
  @State private var password = ""
  @State private var error: String?
  @State private var busy = false
  @FocusState private var focus: Field?

  enum Field { case site, password }

  var body: some View {
    VStack(spacing: 0) {
      PatchHeader()
      ScrollView {
        VStack(alignment: .leading, spacing: 0) {
          Blueprint(reference: "DWG-CARDS — PATCH ADMIN") {
            VStack(alignment: .leading, spacing: 14) {
              Eyebrow(text: "+ Patch admin / Cards", color: .patchYellow)
              PatchTitle(text: "Card programmer", size: 40, color: .white, stop: .patchYellow)
              Text("Tap blank NFC cards one after another. Each one gets the next card number and its own setup link.")
                .font(.body)
                .lineSpacing(3)
                .foregroundStyle(.white.opacity(0.92))
            }
          }
          form.padding(20)
        }
      }
      .scrollDismissesKeyboard(.interactively)
    }
    .background(Color.patchPaper)
    .onAppear { if site.isEmpty { site = model.lastSite } }
  }

  private var form: some View {
    VStack(alignment: .leading, spacing: 18) {
      Text("Sign in").font(.patchSerif(24, relativeTo: .title2)).foregroundStyle(Color.patchInk)
      field("Admin site") {
        TextField(AdminClient.defaultSite, text: $site)
          .keyboardType(.URL)
          .textContentType(.URL)
          .textInputAutocapitalization(.never)
          .autocorrectionDisabled()
          .focused($focus, equals: .site)
          .submitLabel(.next)
          .onSubmit { focus = .password }
      }
      field("Admin password") {
        SecureField("Same as the admin page", text: $password)
          .textContentType(.password)
          .focused($focus, equals: .password)
          .submitLabel(.go)
          .onSubmit(signIn)
      }
      if let error { Feedback(text: error) }
      Button(action: signIn) {
        Text(busy ? "Signing in…" : "Sign in")
      }
      .buttonStyle(PatchButtonStyle())
      .disabled(busy || password.isEmpty || site.isEmpty)
      Text("The app can only create card links and mark cards as written. Manage cards and owners on the admin page.")
        .font(.footnote)
        .foregroundStyle(Color.patchMuted)
      #if targetEnvironment(simulator)
        Button("Try the demo (simulator only)") { model.startDemo() }
          .buttonStyle(PatchButtonStyle(kind: .secondary))
      #endif
    }
    .patchPanel()
  }

  private func field<Input: View>(_ label: String, @ViewBuilder input: () -> Input) -> some View {
    VStack(alignment: .leading, spacing: 7) {
      Text(label).font(.system(size: 13, weight: .semibold)).foregroundStyle(Color.patchInk)
      input()
        .font(.body)
        .padding(.horizontal, 12)
        .frame(minHeight: 48)
        .background(Color.patchSurface)
        .overlay(RoundedRectangle(cornerRadius: 4).strokeBorder(Color(hex: 0xC6CAD2)))
    }
  }

  private func signIn() {
    guard !busy, !password.isEmpty else { return }
    busy = true
    error = nil
    Task {
      do {
        try await model.signIn(site: site, password: password)
        password = ""
      } catch {
        self.error = error.localizedDescription
      }
      busy = false
    }
  }
}
