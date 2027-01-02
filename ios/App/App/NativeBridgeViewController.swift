import Capacitor
import UIKit

class NativeBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(NativePrintPlugin())
        bridge?.registerPluginInstance(FenuNativePlugin())
        bridge?.registerPluginInstance(FenuOnDeviceAI())
        applyCanvasChrome()
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        applyCanvasChrome()
    }

    override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
        super.traitCollectionDidChange(previousTraitCollection)
        applyCanvasChrome()
    }

    override var preferredStatusBarStyle: UIStatusBarStyle {
        traitCollection.userInterfaceStyle == .dark ? .lightContent : .darkContent
    }

    private func applyCanvasChrome() {
        let dark = traitCollection.userInterfaceStyle == .dark
        let canvas = dark
            ? UIColor(red: 14 / 255, green: 14 / 255, blue: 16 / 255, alpha: 1)
            : UIColor(red: 242 / 255, green: 242 / 255, blue: 247 / 255, alpha: 1)
        view.backgroundColor = canvas
        view.window?.backgroundColor = canvas
        bridge?.webView?.isOpaque = false
        bridge?.webView?.backgroundColor = canvas
        bridge?.webView?.scrollView.backgroundColor = canvas
        setNeedsStatusBarAppearanceUpdate()
    }
}

@objc(NativePrintPlugin)
public class NativePrintPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativePrintPlugin"
    public let jsName = "NativePrint"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "print", returnType: CAPPluginReturnPromise)
    ]

    @objc func print(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let webView = self?.bridge?.webView,
                  let presenter = self?.bridge?.viewController,
                  presenter.presentedViewController == nil,
                  UIPrintInteractionController.isPrintingAvailable else {
                call.reject("Printing is not available right now.")
                return
            }
            let controller = UIPrintInteractionController.shared
            let info = UIPrintInfo(dictionary: nil)
            info.jobName = "TabCheck report"
            info.outputType = .general
            controller.printInfo = info
            controller.printFormatter = webView.viewPrintFormatter()
            let presented = controller.present(from: presenter.view.bounds, in: presenter.view, animated: true) { _, _, error in
                if let error = error {
                    call.reject("Could not print the report.", nil, error)
                } else {
                    call.resolve()
                }
            }
            if !presented {
                call.reject("Could not open print preview.")
            }
        }
    }
}
