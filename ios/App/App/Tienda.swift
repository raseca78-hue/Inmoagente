import Capacitor
import StoreKit
import SwiftUI

/// Suscripción InmoAgente Pro (compras dentro de la app de Apple, StoreKit 2).
/// Gratis: 2 pisos y 3 documentos para firmar. Pro: sin límite. Lo ya guardado se ve siempre.
@MainActor
final class Tienda: ObservableObject {
    static let shared = Tienda()

    /// Tienen que ser iguales en App Store Connect y en InmoAgente.storekit.
    static let anual = "com.rafaelsegarra.inmoagente.pro.anual"
    static let mensual = "com.rafaelsegarra.inmoagente.pro.mensual"
    static let productos = [anual, mensual]

    /// Páginas legales que exige Apple en la pantalla de suscripción.
    static let privacidad = URL(string: "https://inmoagente.aulavia.workers.dev/privacidad")!
    static let condiciones = URL(string: "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/")!

    @Published private(set) var esPro = false
    var alCambiar: ((Bool) -> Void)?
    private var escucha: Task<Void, Never>?

    /// Renovaciones, compras en otro dispositivo, reembolsos… llegan por aquí mientras la app está abierta.
    func empezar() {
        guard escucha == nil else { return }
        escucha = Task { [weak self] in
            for await resultado in StoreKit.Transaction.updates {
                if case .verified(let t) = resultado { await t.finish() }
                await self?.actualizar()
            }
        }
    }

    /// Mira en el App Store si hay una suscripción Pro en vigor (verificada por Apple). Funciona sin conexión.
    @discardableResult
    func actualizar() async -> Bool {
        var activa = false
        for await resultado in StoreKit.Transaction.currentEntitlements {
            guard case .verified(let t) = resultado, t.revocationDate == nil, Self.productos.contains(t.productID) else { continue }
            activa = true
        }
        #if DEBUG
        // Instalada desde Xcode, Pro está abierto para poder trabajar. La versión del App Store y la de TestFlight
        // (Release) no pasan por aquí. «Probar como usuario gratis» (Ajustes) usa la suscripción de verdad.
        if !Self.simularGratis { activa = true }
        #endif
        if activa != esPro {
            esPro = activa
            alCambiar?(activa)
        }
        return activa
    }

    /// Vuelve a pedir al App Store las compras de esta cuenta. Da false si se cancela o no hay conexión.
    func restaurar() async -> Bool {
        do { try await AppStore.sync() } catch { return false }
        await actualizar()
        return true
    }

    #if DEBUG
    static var simularGratis: Bool {
        get { UserDefaults.standard.bool(forKey: "simularGratis") }
        set { UserDefaults.standard.set(newValue, forKey: "simularGratis") }
    }
    #endif
}

/// Pantalla de suscripción de Apple: precios en la moneda de cada uno, prueba gratis, restaurar y páginas legales.
struct ProView: View {
    @ObservedObject var tienda: Tienda
    @Environment(\.dismiss) private var dismiss
    let motivo: String?

    private static let verde = Color(red: 11 / 255, green: 110 / 255, blue: 120 / 255)

    var body: some View {
        SubscriptionStoreView(productIDs: Tienda.productos) {
            VStack(spacing: 14) {
                Image(systemName: "house.and.flag.fill")
                    .font(.system(size: 42))
                    .foregroundStyle(Self.verde)
                    .accessibilityHidden(true)
                Text("InmoAgente Pro")
                    .font(.largeTitle.bold())
                if let motivo {
                    Text(motivo)
                        .font(.headline)
                        .multilineTextAlignment(.center)
                }
                VStack(alignment: .leading, spacing: 10) {
                    ventaja("Pisos sin límite, con fotos y documentación", "building.2")
                    ventaja("Encargos, hojas de visita y contratos sin límite", "signature")
                    ventaja("Firma a distancia por WhatsApp, sin coste por firma", "paperplane")
                    ventaja("PDF con tu logo y registro de cada firma", "doc.richtext")
                }
                .padding(.horizontal)
                Text("Gratis puedes tener 2 pisos y 3 documentos para firmar. Lo que ya has guardado lo verás siempre.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
            }
            .padding()
        }
        .tint(Self.verde)
        .subscriptionStoreControlStyle(.prominentPicker)
        .storeButton(.visible, for: .restorePurchases)
        .storeButton(.visible, for: .cancellation)
        .subscriptionStorePolicyDestination(url: Tienda.privacidad, for: .privacyPolicy)
        .subscriptionStorePolicyDestination(url: Tienda.condiciones, for: .termsOfService)
        .onInAppPurchaseCompletion { _, resultado in
            if case .success(.success(let verificacion)) = resultado, case .verified(let t) = verificacion {
                await t.finish()
            }
            if await tienda.actualizar() { dismiss() }
        }
        .onChange(of: tienda.esPro) { _, pro in if pro { dismiss() } }
    }

    private func ventaja(_ texto: String, _ icono: String) -> some View {
        Label {
            Text(texto).font(.subheadline)
        } icon: {
            Image(systemName: icono).foregroundStyle(Self.verde)
        }
    }
}

/// Une la tienda con las pantallas de la app (src/lib/pro.ts).
@objc(TiendaPlugin)
class TiendaPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "TiendaPlugin"
    let jsName = "Tienda"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "estado", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "mostrar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restaurar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "gestionar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "simularGratis", returnType: CAPPluginReturnPromise)
    ]

    override func load() {
        Task { @MainActor [weak self] in
            Tienda.shared.alCambiar = { pro in self?.notifyListeners("cambio", data: ["pro": pro]) }
            Tienda.shared.empezar()
        }
    }

    @objc func estado(_ call: CAPPluginCall) {
        Task { @MainActor in
            let pro = await Tienda.shared.actualizar()
            #if DEBUG
            call.resolve(["pro": pro, "pruebas": true, "simulandoGratis": Tienda.simularGratis])
            #else
            call.resolve(["pro": pro, "pruebas": false, "simulandoGratis": false])
            #endif
        }
    }

    /// Enseña la pantalla de suscripción.
    @objc func mostrar(_ call: CAPPluginCall) {
        let motivo = call.getString("motivo")
        Task { @MainActor [weak self] in
            guard let vc = self?.bridge?.viewController, vc.presentedViewController == nil else {
                call.reject("No se ha podido abrir la pantalla de suscripción.")
                return
            }
            vc.present(UIHostingController(rootView: ProView(tienda: Tienda.shared, motivo: motivo)), animated: true)
            call.resolve()
        }
    }

    @objc func restaurar(_ call: CAPPluginCall) {
        Task { @MainActor in
            let ok = await Tienda.shared.restaurar()
            call.resolve(["ok": ok, "pro": Tienda.shared.esPro])
        }
    }

    /// Pantalla de Apple para cambiar o cancelar la suscripción.
    @objc func gestionar(_ call: CAPPluginCall) {
        Task { @MainActor [weak self] in
            guard let escena = self?.bridge?.viewController?.view.window?.windowScene else {
                call.reject("No se ha podido abrir la suscripción.")
                return
            }
            do {
                try await AppStore.showManageSubscriptions(in: escena)
                call.resolve()
            } catch {
                call.reject("No se ha podido abrir la suscripción.", nil, error)
            }
        }
    }

    /// Solo hace algo en la versión instalada desde Xcode.
    @objc func simularGratis(_ call: CAPPluginCall) {
        #if DEBUG
        let si = call.getBool("si") ?? false
        Task { @MainActor in
            Tienda.simularGratis = si
            await Tienda.shared.actualizar()
            call.resolve()
        }
        #else
        call.resolve()
        #endif
    }
}
