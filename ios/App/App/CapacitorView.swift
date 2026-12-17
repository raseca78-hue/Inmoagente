import SwiftUI
import Capacitor
import LocalAuthentication

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        InmoViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// Pantalla principal con los complementos propios de InmoAgente.
class InmoViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(BloqueoPlugin())
    }
}

/// Face ID, Touch ID o el código del iPhone, para proteger los datos de los clientes.
@objc(BloqueoPlugin)
class BloqueoPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "BloqueoPlugin"
    let jsName = "Bloqueo"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "disponible", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "desbloquear", returnType: CAPPluginReturnPromise)
    ]

    @objc func disponible(_ call: CAPPluginCall) {
        let context = LAContext()
        var tipo = "ninguno"
        if context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) {
            tipo = context.biometryType == .faceID ? "faceid" : "touchid"
        } else if context.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) {
            tipo = "codigo"
        }
        call.resolve(["tipo": tipo])
    }

    @objc func desbloquear(_ call: CAPPluginCall) {
        let motivo = call.getString("motivo") ?? "Para abrir InmoAgente."
        LAContext().evaluatePolicy(.deviceOwnerAuthentication, localizedReason: motivo) { ok, _ in
            call.resolve(["ok": ok])
        }
    }
}
