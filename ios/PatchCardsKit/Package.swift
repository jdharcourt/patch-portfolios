// swift-tools-version: 6.0
import PackageDescription

// Card programming logic shared by the iOS app. It has no CoreNFC or UIKit
// code, so `swift test` runs it on a Mac without a simulator.
let package = Package(
  name: "PatchCardsKit",
  platforms: [.iOS(.v17), .macOS(.v14)],
  products: [.library(name: "PatchCardsKit", targets: ["PatchCardsKit"])],
  targets: [
    .target(name: "PatchCardsKit"),
    .testTarget(name: "PatchCardsKitTests", dependencies: ["PatchCardsKit"]),
  ]
)
