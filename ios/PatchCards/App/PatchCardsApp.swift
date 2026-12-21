import SwiftUI

@main
struct PatchCardsApp: App {
  @State private var model = AppModel()

  var body: some Scene {
    WindowGroup {
      Group {
        if let programmer = model.programmer, let session = model.session {
          ProgrammerView(programmer: programmer, session: session)
        } else {
          SignInView()
        }
      }
      .environment(model)
      .preferredColorScheme(.light)
      .tint(.patchAccent)
    }
  }
}
