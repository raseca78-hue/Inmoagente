import SwiftUI
import Capacitor
import LocalAuthentication
import VisionKit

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
        bridge?.registerPluginInstance(EscanerPlugin())
        bridge?.registerPluginInstance(TiendaPlugin())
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

/// Escáner de documentos de Apple (el de Notas): encuentra la hoja, la recorta y la pone recta.
@objc(EscanerPlugin)
class EscanerPlugin: CAPPlugin, CAPBridgedPlugin, VNDocumentCameraViewControllerDelegate {
    let identifier = "EscanerPlugin"
    let jsName = "Escaner"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "escanear", returnType: CAPPluginReturnPromise)
    ]
    private static let ladoMax: CGFloat = 2000
    private static let maxHojas = 30
    private var llamada: CAPPluginCall?

    @objc func escanear(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard VNDocumentCameraViewController.isSupported else {
                call.resolve(["disponible": false, "hojas": [String]()])
                return
            }
            guard self.llamada == nil, let vc = self.bridge?.viewController else {
                call.reject("El escáner ya está abierto.")
                return
            }
            self.llamada = call
            let camara = VNDocumentCameraViewController()
            camara.delegate = self
            vc.present(camara, animated: true)
        }
    }

    private func terminar(_ camara: VNDocumentCameraViewController, _ hojas: [String]) {
        camara.dismiss(animated: true)
        llamada?.resolve(["disponible": true, "hojas": hojas])
        llamada = nil
    }

    func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFinishWith scan: VNDocumentCameraScan) {
        var hojas: [String] = []
        for i in 0..<min(scan.pageCount, Self.maxHojas) {
            autoreleasepool {
                if let jpeg = Self.reducir(scan.imageOfPage(at: i)).jpegData(compressionQuality: 0.85) {
                    hojas.append(jpeg.base64EncodedString())
                }
            }
        }
        terminar(controller, hojas)
    }

    func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) {
        terminar(controller, [])
    }

    func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFailWithError error: Error) {
        controller.dismiss(animated: true)
        llamada?.reject("No se ha podido usar la cámara.", nil, error)
        llamada = nil
    }

    private static func reducir(_ img: UIImage) -> UIImage {
        let lado = max(img.size.width, img.size.height) * img.scale
        let k = min(1, ladoMax / max(lado, 1))
        let t = CGSize(width: (img.size.width * img.scale * k).rounded(), height: (img.size.height * img.scale * k).rounded())
        let formato = UIGraphicsImageRendererFormat()
        formato.scale = 1
        formato.opaque = true
        return UIGraphicsImageRenderer(size: t, format: formato).image { _ in img.draw(in: CGRect(origin: .zero, size: t)) }
    }
}
