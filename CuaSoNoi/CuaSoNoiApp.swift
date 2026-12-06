import SwiftUI

@main
struct CuaSoNoiApp: App {
    @StateObject private var pip = PiPManager()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(pip)
                .preferredColorScheme(.dark)
        }
    }
}
