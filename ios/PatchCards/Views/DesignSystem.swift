import SwiftUI

// Patch's design tokens, taken from the portfolio site's globals.css so the
// app matches joinpatch.org and the admin page.
extension Color {
  static let patchPaper = Color(hex: 0xF7F7F2)
  static let patchSurface = Color(hex: 0xFAFAF7)
  static let patchInk = Color(hex: 0x22252B)
  static let patchMuted = Color(hex: 0x5A6372)
  static let patchLine = Color(hex: 0xBEDBFF).opacity(0.5)
  static let patchAccent = Color(hex: 0x0751CF)
  static let patchBlueprint = Color(hex: 0x4A7FBF)
  static let patchYellow = Color(hex: 0xFFB100)
  static let patchYellowPressed = Color(hex: 0xE69F00)
  static let patchYellowEdge = Color(hex: 0xBD8100)

  init(hex: UInt32) {
    self.init(
      red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255,
      blue: Double(hex & 0xFF) / 255)
  }
}

extension Font {
  /// Headings use Georgia, like the site.
  static func patchSerif(_ size: CGFloat, relativeTo style: TextStyle = .largeTitle) -> Font {
    .custom("Georgia", size: size, relativeTo: style)
  }

  /// Eyebrows, labels and card numbers use Courier New.
  static func patchMono(_ size: CGFloat, relativeTo style: TextStyle = .caption) -> Font {
    .custom("Courier New", size: size, relativeTo: style).weight(.semibold)
  }
}

/// Small uppercase monospace label, like the site's `.eyebrow`.
struct Eyebrow: View {
  let text: String
  var color: Color = .patchMuted

  var body: some View {
    Text(text.uppercased())
      .font(.patchMono(11))
      .tracking(1.2)
      .foregroundStyle(color)
  }
}

/// A Georgia heading ending in Patch's coloured full stop.
struct PatchTitle: View {
  let text: String
  var size: CGFloat = 34
  var color: Color = .patchInk
  var stop: Color = .patchAccent

  var body: some View {
    (Text(text).foregroundStyle(color) + Text(".").foregroundStyle(stop))
      .font(.patchSerif(size))
      .tracking(-0.5)
  }
}

/// Patch's blueprint panel: blue paper with fine and coarse white grid lines,
/// corner crosses and a drawing reference, as on the profile hero.
struct Blueprint<Content: View>: View {
  var reference: String = "PATCH CARDS"
  @ViewBuilder var content: Content

  var body: some View {
    content
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, 24)
      .padding(.top, 40)
      .padding(.bottom, 44)
      .background {
        ZStack(alignment: .bottomLeading) {
          Color.patchBlueprint
          Canvas { context, size in
            func grid(_ step: CGFloat, _ opacity: Double) {
              var path = Path()
              for x in stride(from: 0, through: size.width, by: step) {
                path.move(to: CGPoint(x: x, y: 0))
                path.addLine(to: CGPoint(x: x, y: size.height))
              }
              for y in stride(from: 0, through: size.height, by: step) {
                path.move(to: CGPoint(x: 0, y: y))
                path.addLine(to: CGPoint(x: size.width, y: y))
              }
              context.stroke(path, with: .color(.white.opacity(opacity)), lineWidth: 1)
            }
            grid(16, 0.08)
            grid(80, 0.25)
          }
          RadialGradient(
            colors: [.clear, .black.opacity(0.1)], center: .center, startRadius: 120,
            endRadius: 420)
          Image("Rocket")
            .resizable()
            .renderingMode(.template)
            .scaledToFit()
            .frame(width: 150)
            .foregroundStyle(.white.opacity(0.35))
            .offset(x: -36, y: 30)
            .accessibilityHidden(true)
        }
        .overlay(alignment: .topLeading) { cross.padding(10) }
        .overlay(alignment: .topTrailing) { cross.padding(10) }
        .overlay(alignment: .bottomTrailing) {
          Text(reference).font(.patchMono(9)).tracking(1).foregroundStyle(.white.opacity(0.6))
            .padding(12)
            .accessibilityHidden(true)
        }
        .clipped()
      }
      .foregroundStyle(.white)
  }

  private var cross: some View {
    Text("+").font(.patchMono(14)).foregroundStyle(.white.opacity(0.7)).accessibilityHidden(true)
  }
}

/// Buttons styled like the site's `.button` and `.button.primary`.
struct PatchButtonStyle: ButtonStyle {
  enum Kind { case primary, secondary, onBlueprint }
  var kind: Kind = .primary
  @Environment(\.isEnabled) private var isEnabled

  func makeBody(configuration: Configuration) -> some View {
    let shape = RoundedRectangle(cornerRadius: 4)
    configuration.label
      .font(.system(size: 15, weight: .semibold))
      .padding(.horizontal, 17)
      .frame(maxWidth: .infinity, minHeight: 52)
      .foregroundStyle(kind == .onBlueprint ? Color.white : Color.patchInk)
      .background(background(pressed: configuration.isPressed), in: shape)
      .overlay(alignment: .bottom) {
        Rectangle().fill(edge).frame(height: 2)
      }
      .clipShape(shape)
      .overlay {
        if kind != .primary {
          shape.strokeBorder(
            kind == .onBlueprint ? Color.white.opacity(0.5) : Color(hex: 0xC6CAD2).opacity(0.5))
        }
      }
      .opacity(isEnabled ? 1 : 0.55)
  }

  private func background(pressed: Bool) -> Color {
    switch kind {
    case .primary: pressed ? .patchYellowPressed : .patchYellow
    case .secondary: pressed ? Color(hex: 0xE4E6EA) : Color(hex: 0xF1F2F4)
    case .onBlueprint: pressed ? Color.white.opacity(0.18) : Color.patchBlueprint
    }
  }

  private var edge: Color {
    switch kind {
    case .primary: .patchYellowEdge
    case .secondary: Color(hex: 0x6F7B90).opacity(0.1)
    case .onBlueprint: .clear
    }
  }
}

/// A white panel with the site's hairline border and offset blue shadow.
struct PatchPanel: ViewModifier {
  func body(content: Content) -> some View {
    content
      .padding(20)
      .frame(maxWidth: .infinity, alignment: .leading)
      .background(.white)
      .overlay(Rectangle().strokeBorder(Color.patchLine))
      .background(Color.patchAccent.opacity(0.04).offset(x: 4, y: 4))
  }
}

extension View {
  func patchPanel() -> some View { modifier(PatchPanel()) }
}

/// Status pill matching the admin page's card table.
struct StatusBadge: View {
  enum Kind { case written, waiting, problem }
  let text: String
  let kind: Kind

  var body: some View {
    Text(text.uppercased())
      .font(.patchMono(10))
      .tracking(0.8)
      .padding(.horizontal, 8)
      .padding(.vertical, 4)
      .foregroundStyle(foreground)
      .background(background, in: Capsule())
  }

  private var foreground: Color {
    switch kind {
    case .written: .patchAccent
    case .waiting: Color(hex: 0x7A5000)
    case .problem: Color(hex: 0xA3261B)
    }
  }

  private var background: Color {
    switch kind {
    case .written: Color(hex: 0xEFF6FF)
    case .waiting: Color(hex: 0xFFF3D6)
    case .problem: Color(hex: 0xFDECEA)
    }
  }
}

/// The site header: Patch logo, divider and section label.
struct PatchHeader<Trailing: View>: View {
  @ViewBuilder var trailing: Trailing

  var body: some View {
    HStack(spacing: 0) {
      Image("PatchLogo")
        .resizable()
        .renderingMode(.template)
        .scaledToFit()
        .frame(height: 30)
        .foregroundStyle(Color.patchInk)
        .accessibilityLabel("Patch")
      Rectangle().fill(Color(hex: 0xC6CAD2)).frame(width: 1, height: 18).padding(.horizontal, 12)
      Eyebrow(text: "Cards")
      Spacer()
      trailing
    }
    .padding(.horizontal, 20)
    .frame(height: 64)
    .background(Color.patchPaper)
    .overlay(alignment: .bottom) { Rectangle().fill(Color.patchLine).frame(height: 1) }
  }
}

extension PatchHeader where Trailing == EmptyView {
  init() { self.init { EmptyView() } }
}

/// Inline message, like the site's `.feedback` boxes.
struct Feedback: View {
  let text: String
  var isError = true

  var body: some View {
    Text(text)
      .font(.footnote)
      .foregroundStyle(isError ? Color(hex: 0xA3261B) : Color.patchInk)
      .padding(12)
      .frame(maxWidth: .infinity, alignment: .leading)
      .background(isError ? Color(hex: 0xFDECEA) : Color(hex: 0xEFF6FF))
      .overlay(Rectangle().strokeBorder(isError ? Color(hex: 0xF3C4BE) : Color(hex: 0xBEDBFF)))
  }
}
